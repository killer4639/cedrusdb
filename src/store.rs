//! The database file and its log. This is the only place the database is modified.

use std::io;
use std::path::Path;
use std::sync::Arc;
use std::thread::{self, JoinHandle};

use parking_lot::{Mutex, RwLock, RwLockReadGuard};

use crate::layout::read_header;
use crate::log::Log;
use crate::mapped::Mapping;
use crate::pages::{PageFile, write_until_closed};
use crate::tx::{Tx, Write};
use crate::wal::{Wal, encode};

pub enum Applied {
    /// In memory, and durable once the log reaches this sequence number.
    Logged(u64),
    /// Nothing happened: the file must first grow to this length.
    NeedsSpace(usize),
}

pub struct Store {
    /// Batches and remaps exclude all operations, even readers below the root.
    mapping: RwLock<Mapping>,
    log: Arc<Log>,
    /// Held while logged changes go to the file. Lock before `mapping`.
    pages: Arc<Mutex<PageFile>>,
    /// Guards the header and free lists, and keeps log order equal to memory order.
    allocator: Mutex<()>,
    async_writes: bool,
    threads: Vec<JoinHandle<()>>,
}

impl Store {
    /// Opens the file and replays its log, `<path>.wal`.
    pub fn open(path: &Path) -> io::Result<Self> {
        let mapping = Mapping::open(path)?;
        let mut wal_path = path.as_os_str().to_owned();
        wal_path.push(".wal");
        let mut wal = Wal::open(Path::new(&wal_path))?;
        if mapping.len() == 0 {
            // Left over from a database that was deleted.
            wal.clear()?;
        }
        let mut store = Store {
            pages: Arc::new(Mutex::new(PageFile::new(mapping.file()?))),
            mapping: RwLock::new(mapping),
            log: Arc::new(Log::new(wal)),
            allocator: Mutex::new(()),
            async_writes: false,
            threads: Vec::new(),
        };
        store.checkpoint()?;
        let (log, pages) = (store.log.clone(), store.pages.clone());
        store
            .threads
            .push(thread::spawn(move || write_until_closed(&log, &pages)));
        Ok(store)
    }

    /// Makes `commit` return without waiting; a background thread writes the log instead.
    pub fn start_async_writes(&mut self) {
        if !self.async_writes {
            self.async_writes = true;
            let log = self.log.clone();
            self.threads
                .push(thread::spawn(move || log.flush_until_closed()));
        }
    }

    pub fn pin(&self) -> RwLockReadGuard<'_, Mapping> {
        self.mapping.read()
    }

    pub fn exclusive(&self, change: impl Fn(&mut Tx)) -> io::Result<()> {
        loop {
            let applied = self.apply(&self.mapping.write(), &change)?;
            match applied {
                Applied::Logged(seq) => return self.commit(seq),
                Applied::NeedsSpace(len) => self.grow(len)?,
            }
        }
    }

    /// The caller must write-lock the mapping or every affected node.
    pub fn apply(&self, mapping: &Mapping, change: impl FnOnce(&mut Tx)) -> io::Result<Applied> {
        let _turn = self.allocator.lock();
        self.log.check()?;
        let mut tx = Tx::new(mapping);
        change(&mut tx);
        let writes = tx.into_writes();
        if writes.is_empty() {
            return Ok(Applied::Logged(self.log.latest()));
        }
        let needed = end_of(&writes);
        if needed > mapping.len() {
            return Ok(Applied::NeedsSpace(needed));
        }
        let entry = encode(&writes)?;
        for write in &writes {
            // SAFETY: the caller's locks and `_turn` cover every range written.
            unsafe { mapping.write(write.offset, &write.bytes) };
        }
        Ok(Applied::Logged(self.log.append(&entry)))
    }

    /// Finishes a write: unless writes are asynchronous, returns once entry `seq` is
    /// durable. Call without holding `pin`.
    pub fn commit(&self, seq: u64) -> io::Result<()> {
        if !self.async_writes {
            self.log.wait(seq)?;
        }
        self.log.wait_for_room();
        Ok(())
    }

    /// Returns once every change made so far is durable.
    pub fn sync(&self) -> io::Result<()> {
        self.log.wait(self.log.latest())
    }

    /// Grows the file, by doubling, to at least `needed` bytes. Call without `pin`.
    pub fn grow(&self, needed: usize) -> io::Result<()> {
        let mut pages = self.pages.lock();
        let mut mapping = self.mapping.write();
        if needed <= mapping.len() {
            return Ok(());
        }
        self.flush(&mut pages, &mut mapping)?;
        mapping.grow(needed)
    }

    /// Writes all logged changes to the database file, empties the log, and frees the
    /// mapping's private pages.
    pub fn checkpoint(&self) -> io::Result<()> {
        let mut pages = self.pages.lock();
        self.flush(&mut pages, &mut self.mapping.write())
    }

    fn flush(&self, pages: &mut PageFile, mapping: &mut Mapping) -> io::Result<()> {
        self.log.checkpoint(|entries| {
            if entries.is_empty() {
                return Ok(());
            }
            if let Some(needed) = entries.iter().map(|writes| end_of(writes)).max()
                && needed > mapping.len()
            {
                mapping.grow(needed)?;
            }
            pages.write(&entries)?;
            mapping.remap()
        })
    }
}

impl Drop for Store {
    fn drop(&mut self) {
        self.log.close();
        for thread in self.threads.drain(..) {
            let _ = thread.join();
        }
    }
}

/// The allocation end these writes set, or 0. Every allocation from the end of the file
/// writes the header.
fn end_of(writes: &[Write]) -> usize {
    writes
        .iter()
        .filter(|write| write.offset == 0)
        .filter_map(|write| read_header(&write.bytes[..]))
        .map(|header| header.end as usize)
        .max()
        .unwrap_or(0)
}
