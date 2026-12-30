//! Writes logged changes to the database file. A background thread does this one full
//! log at a time, while reads and writes carry on.

use std::collections::BTreeMap;
use std::collections::btree_map::Entry;
use std::fs::File;
use std::io::{self, Read as _, Seek as _, SeekFrom, Write as _};

use parking_lot::Mutex;

use crate::log::Log;
use crate::tx::Write;

const BLOCK: usize = 4096;

pub struct PageFile {
    file: File,
}

impl PageFile {
    pub fn new(file: File) -> Self {
        PageFile { file }
    }

    /// Returns once the changes, which must already be in the log, are on disk. Each
    /// block is written once, however many entries changed it.
    ///
    /// Safe while the file is mapped: every block touched was changed in memory first,
    /// so the mapping has its own private copy of it.
    pub fn write(&mut self, entries: &[Vec<Write>]) -> io::Result<()> {
        let mut blocks = BTreeMap::new();
        for write in entries.iter().flatten() {
            let mut at = write.offset;
            let mut rest = &write.bytes[..];
            while !rest.is_empty() {
                let start = at as usize % BLOCK;
                let (now, later) = rest.split_at(rest.len().min(BLOCK - start));
                let block = match blocks.entry(at - start as u64) {
                    Entry::Occupied(entry) => entry.into_mut(),
                    Entry::Vacant(entry) => {
                        let block = self.read_block(*entry.key())?;
                        entry.insert(block)
                    }
                };
                block[start..start + now.len()].copy_from_slice(now);
                at += now.len() as u64;
                rest = later;
            }
        }
        for (at, block) in &blocks {
            self.file.seek(SeekFrom::Start(*at))?;
            self.file.write_all(block)?;
        }
        self.file.sync_all()
    }

    fn read_block(&mut self, at: u64) -> io::Result<Vec<u8>> {
        let mut block = vec![0; BLOCK];
        self.file.seek(SeekFrom::Start(at))?;
        self.file.read_exact(&mut block)?;
        Ok(block)
    }
}

/// The page thread's loop: empties the log whenever it fills up.
pub fn write_until_closed(log: &Log, pages: &Mutex<PageFile>) {
    while log.wait_until_full() {
        // A failure is remembered, and reported by later calls.
        if write_full_log(log, &mut pages.lock()).is_err() {
            log.fail();
            return;
        }
    }
}

fn write_full_log(log: &Log, pages: &mut PageFile) -> io::Result<()> {
    // `None` if a checkpoint emptied the log first.
    let Some(mut old) = log.rotate()? else {
        return Ok(());
    };
    pages.write(&old.entries()?)?;
    old.discard()
}
