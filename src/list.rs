//! Linked lists of records. A list is named by the offset of its first record; 0 is empty.

use std::collections::HashSet;

use crate::alloc::free;
use crate::hash::Hash;
use crate::layout::{Sink, Source, read_record, write_next};

/// Returns the offset of the record holding `key`.
pub fn find(file: &(impl Source + ?Sized), mut at: u64, key: &[u8]) -> Option<u64> {
    while at != 0 {
        let record = read_record(file, at);
        if record.key == key {
            return Some(at);
        }
        at = record.next;
    }
    None
}

/// Unlinks and frees the record holding `key`, if any, and returns the new head.
pub fn remove(file: &mut impl Sink, head: u64, key: &[u8]) -> u64 {
    let (mut previous, mut at) = (0, head);
    while at != 0 {
        let record = read_record(file, at);
        let next = record.next;
        if record.key == key {
            if previous != 0 {
                write_next(file, previous, next);
            }
            free(file, at);
            return if previous == 0 { next } else { head };
        }
        (previous, at) = (at, next);
    }
    head
}

pub fn distinct_hashes(file: &impl Source, mut at: u64) -> usize {
    let mut hashes: HashSet<Hash> = HashSet::new();
    while at != 0 {
        let record = read_record(file, at);
        hashes.insert(record.hash);
        at = record.next;
    }
    hashes.len()
}
