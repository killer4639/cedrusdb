//! The lazy-trie with file offsets in place of pointers, safe to share between threads.

use std::io;
use std::path::Path;

mod batch;
pub use batch::Batch;

use crate::alloc::alloc_node;
use crate::hash::Hasher;
use crate::layout::{
    HEADER_SIZE, Header, Slot, Source, read_header, read_record, read_slot, write_header,
};
use crate::list;
use crate::locks;
use crate::restructure::{insert, remove};
use crate::store::{Applied, Store};

pub struct DiskTrie {
    store: Store,
    hasher: Hasher,
    /// Fixed at creation, so they are read once and need no lock.
    root: u64,
    sluggishness: usize,
}

impl DiskTrie {
    /// Opens the database at `path`, creating it if the file is missing or empty.
    /// `hasher` must be the one the database was created with. `sluggishness`, the most
    /// distinct hashes one list may hold, applies only when creating.
    pub fn open(path: impl AsRef<Path>, hasher: Hasher, sluggishness: u32) -> io::Result<Self> {
        assert!(sluggishness >= 1, "sluggishness must be at least 1");
        let store = Store::open(path.as_ref())?;
        // All zeros: new, or a crash happened before initialization was logged.
        let is_new = {
            let mapping = store.pin();
            mapping.read(0, mapping.len()).iter().all(|&byte| byte == 0)
        };
        if is_new {
            initialize(&store, sluggishness)?;
        }
        let header = {
            let mapping = store.pin();
            (mapping.len() >= HEADER_SIZE)
                .then(|| read_header(&*mapping))
                .flatten()
        };
        let Some(header) = header else {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "not a database"));
        };
        Ok(DiskTrie {
            store,
            hasher,
            root: header.root,
            sluggishness: header.sluggishness as usize,
        })
    }

    /// Lets `insert`, `delete` and `write` return before durability. A crash may
    /// lose a suffix of these changes, but never part of a batch.
    pub fn with_async_writes(mut self) -> Self {
        self.store.start_async_writes();
        self
    }

    /// Returns once every change made so far is durable.
    pub fn sync(&self) -> io::Result<()> {
        self.store.sync()
    }

    /// Writes logged changes to the database file. Not needed for durability, and a
    /// background thread does it whenever the log fills up.
    pub fn checkpoint(&self) -> io::Result<()> {
        self.store.checkpoint()
    }

    /// Inserts the key, or replaces its value if it is already present.
    /// Unless writes are asynchronous, it is durable once this returns `Ok`.
    pub fn insert(&self, key: &[u8], value: &[u8]) -> io::Result<()> {
        let hash = (self.hasher)(key);
        loop {
            let applied = {
                let mapping = self.store.pin();
                let leaf = locks::write_leaf(&mapping, self.root, &hash);
                self.store.apply(&mapping, |tx| {
                    insert(
                        tx,
                        leaf.node,
                        leaf.depth,
                        hash,
                        key,
                        value,
                        self.sluggishness,
                    );
                })?
            };
            // Locks are released by now, so other writers can join the same fsync.
            match applied {
                Applied::Logged(seq) => return self.store.commit(seq),
                Applied::NeedsSpace(len) => self.store.grow(len)?,
            }
        }
    }

    /// Returns a copy of the value stored for the key, if any. It may see a write whose
    /// `insert` has not returned yet.
    pub fn get(&self, key: &[u8]) -> Option<Vec<u8>> {
        let hash = (self.hasher)(key);
        let mapping = self.store.pin();
        let leaf = locks::read(&mapping, self.root, &hash);
        let Slot::List(head) = read_slot(&*mapping, leaf.node, hash[leaf.depth] as usize) else {
            return None;
        };
        let at = list::find(&*mapping, head, key)?;
        Some(read_record(&*mapping, at).value.to_vec())
    }

    /// Removes the key if it is present.
    pub fn delete(&self, key: &[u8]) -> io::Result<()> {
        let hash = (self.hasher)(key);
        loop {
            let applied = {
                let mapping = self.store.pin();
                let _path = locks::write_path(&mapping, self.root, &hash);
                self.store.apply(&mapping, |tx| {
                    remove(tx, self.root, 0, hash, key);
                })?
            };
            match applied {
                Applied::Logged(seq) => return self.store.commit(seq),
                Applied::NeedsSpace(len) => self.store.grow(len)?,
            }
        }
    }
}

/// Writes the header and an empty root node, as one change.
fn initialize(store: &Store, sluggishness: u32) -> io::Result<()> {
    store.exclusive(|tx| {
        let new = Header {
            sluggishness,
            root: 0,
            end: HEADER_SIZE as u64,
        };
        write_header(tx, &new);
        let root = alloc_node(tx);
        // Read the header again: `alloc_node` has moved `end`.
        let mut header = read_header(tx).expect("header was just written");
        header.root = root;
        write_header(tx, &header);
    })?;
    store.checkpoint()
}
