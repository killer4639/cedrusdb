use std::io;

use super::DiskTrie;
use crate::restructure::{insert, remove};

/// An ordered set of changes to apply together with [`DiskTrie::write`].
#[derive(Default)]
pub struct Batch {
    ops: Vec<Op>,
}

enum Op {
    Insert(Vec<u8>, Vec<u8>),
    Delete(Vec<u8>),
}

impl Batch {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn insert(&mut self, key: &[u8], value: &[u8]) {
        self.ops.push(Op::Insert(key.to_vec(), value.to_vec()));
    }

    pub fn delete(&mut self, key: &[u8]) {
        self.ops.push(Op::Delete(key.to_vec()));
    }
}

impl DiskTrie {
    /// Applies changes in order as one atomic write. Each lookup sees the state
    /// before or after the batch. With async writes, call `sync` for durability.
    pub fn write(&self, batch: Batch) -> io::Result<()> {
        self.store.exclusive(|tx| {
            for op in &batch.ops {
                match op {
                    Op::Insert(key, value) => {
                        let hash = (self.hasher)(key);
                        insert(tx, self.root, 0, hash, key, value, self.sluggishness);
                    }
                    Op::Delete(key) => remove(tx, self.root, 0, (self.hasher)(key), key),
                }
            }
        })
    }
}
