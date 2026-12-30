//! On-disk format. All integers are little-endian, and every pointer is a byte offset
//! from the start of the file.
//!
//! ```text
//! file:   header (4096 bytes) | blocks: tag 8 | payload | tag 8
//! header: magic 8 | version 4 | sluggishness 4 | root offset 8 | end 8 |
//!         free node 8 | hole count 8 | next-fit cursor 8 | hole chunk offsets 8 each
//! node:   256 slots x 8 bytes | bitmask 32 | lock 8
//! slot:   0 = empty, else offset of a node, or offset of a list's first record with bit 0 set
//! bitmask: bit i is set when slot i is not empty
//! record: next 8 | hash 32 | key_len 4 | value_len 4 | key | value | padding
//! ```
//!
//! Nodes and records are block payloads; `holes.rs` describes the tags.
//!
//! A lock is used only in memory. Transactions never write it, so it is always zero,
//! meaning unlocked, in the log and the file.

use crate::FANOUT;
use crate::hash::{HASH_LEN, Hash};

pub const HEADER_SIZE: usize = 4096;
pub const SLOT_SIZE: usize = 8;
pub const SLOTS_SIZE: usize = FANOUT * SLOT_SIZE;
/// Where the lock is within a node.
pub const LOCK_AT: usize = SLOTS_SIZE + FANOUT / 8;
pub const NODE_SIZE: usize = LOCK_AT + 8;
pub const RECORD_HEADER_SIZE: usize = 16 + HASH_LEN;
pub const ALIGN: usize = 8;

const MAGIC: &[u8; 8] = b"CEDRUSDB";
const VERSION: u32 = 5;
/// Offsets are multiples of `ALIGN`, so the low bit is free to mark a list.
const LIST_TAG: u64 = 1;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Slot {
    Empty,
    /// Offset of the first record.
    List(u64),
    /// Offset of the child node.
    Child(u64),
}

pub struct Header {
    pub sluggishness: u32,
    pub root: u64,
    /// Offset of the first unused byte.
    pub end: u64,
}

pub struct Record<'a> {
    /// Offset of the next record in the list, or 0 at the end.
    pub next: u64,
    pub hash: Hash,
    pub key: &'a [u8],
    pub value: &'a [u8],
}

/// Something database bytes can be read from.
pub trait Source {
    fn read(&self, at: u64, len: usize) -> &[u8];
}

/// Something changes can be written to.
pub trait Sink: Source {
    fn write(&mut self, at: u64, bytes: &[u8]);
}

impl Source for [u8] {
    fn read(&self, at: u64, len: usize) -> &[u8] {
        &self[at as usize..at as usize + len]
    }
}

fn read_u32(file: &(impl Source + ?Sized), at: u64) -> u32 {
    u32::from_le_bytes(file.read(at, 4).try_into().unwrap())
}

pub fn read_u64(file: &(impl Source + ?Sized), at: u64) -> u64 {
    u64::from_le_bytes(file.read(at, 8).try_into().unwrap())
}

pub fn write_header(file: &mut impl Sink, header: &Header) {
    let mut bytes = [0; 32];
    bytes[..8].copy_from_slice(MAGIC);
    bytes[8..12].copy_from_slice(&VERSION.to_le_bytes());
    bytes[12..16].copy_from_slice(&header.sluggishness.to_le_bytes());
    bytes[16..24].copy_from_slice(&header.root.to_le_bytes());
    bytes[24..].copy_from_slice(&header.end.to_le_bytes());
    file.write(0, &bytes);
}

/// Returns `None` if this is not a database file of the current version.
pub fn read_header(file: &(impl Source + ?Sized)) -> Option<Header> {
    let bytes = file.read(0, 32);
    if &bytes[..8] != MAGIC || bytes[8..12] != VERSION.to_le_bytes() {
        return None;
    }
    Some(Header {
        sluggishness: u32::from_le_bytes(bytes[12..16].try_into().unwrap()),
        root: u64::from_le_bytes(bytes[16..24].try_into().unwrap()),
        end: u64::from_le_bytes(bytes[24..].try_into().unwrap()),
    })
}

pub fn read_slot(file: &(impl Source + ?Sized), node: u64, index: usize) -> Slot {
    assert!(index < FANOUT);
    match read_u64(file, node + (index * SLOT_SIZE) as u64) {
        0 => Slot::Empty,
        raw if raw & LIST_TAG != 0 => Slot::List(raw & !LIST_TAG),
        raw => Slot::Child(raw),
    }
}

pub fn write_slot(file: &mut impl Sink, node: u64, index: usize, slot: Slot) {
    assert!(index < FANOUT);
    let raw = match slot {
        Slot::Empty => 0,
        Slot::List(offset) => offset | LIST_TAG,
        Slot::Child(offset) => offset,
    };
    file.write(node + (index * SLOT_SIZE) as u64, &raw.to_le_bytes());

    let word_at = mask_word(node, index / 64);
    let old = read_u64(file, word_at);
    let bit = 1 << (index % 64);
    let new = if raw == 0 { old & !bit } else { old | bit };
    if new != old {
        file.write(word_at, &new.to_le_bytes());
    }
}

fn mask_word(node: u64, word: usize) -> u64 {
    node + (SLOTS_SIZE + word * 8) as u64
}

/// Yields the indexes of a node's non-empty slots, in order.
pub struct UsedSlots([u64; FANOUT / 64]);

/// Reads only the bitmask. Later changes to the node do not affect the result.
pub fn used_slots(file: &(impl Source + ?Sized), node: u64) -> UsedSlots {
    UsedSlots(std::array::from_fn(|word| {
        read_u64(file, mask_word(node, word))
    }))
}

impl Iterator for UsedSlots {
    type Item = usize;

    fn next(&mut self) -> Option<usize> {
        let word = self.0.iter().position(|&bits| bits != 0)?;
        let bit = self.0[word].trailing_zeros() as usize;
        // Clears the lowest set bit.
        self.0[word] &= self.0[word] - 1;
        Some(word * 64 + bit)
    }
}

/// Bytes a record occupies, including padding.
pub fn record_size(key_len: usize, value_len: usize) -> usize {
    (RECORD_HEADER_SIZE + key_len + value_len).next_multiple_of(ALIGN)
}

pub fn write_record(file: &mut impl Sink, offset: u64, record: &Record) {
    let key_len = u32::try_from(record.key.len()).expect("key too long");
    let value_len = u32::try_from(record.value.len()).expect("value too long");
    let mut bytes = Vec::with_capacity(record_size(record.key.len(), record.value.len()));
    bytes.extend_from_slice(&record.next.to_le_bytes());
    bytes.extend_from_slice(&record.hash);
    bytes.extend_from_slice(&key_len.to_le_bytes());
    bytes.extend_from_slice(&value_len.to_le_bytes());
    bytes.extend_from_slice(record.key);
    bytes.extend_from_slice(record.value);
    file.write(offset, &bytes);
}

pub fn write_next(file: &mut impl Sink, record: u64, next: u64) {
    file.write(record, &next.to_le_bytes());
}

pub fn read_record(file: &(impl Source + ?Sized), at: u64) -> Record<'_> {
    let hash_at = at + 8;
    let lengths_at = hash_at + HASH_LEN as u64;
    let key_len = read_u32(file, lengths_at) as usize;
    let value_len = read_u32(file, lengths_at + 4) as usize;
    let key_at = at + RECORD_HEADER_SIZE as u64;
    Record {
        next: read_u64(file, at),
        hash: file.read(hash_at, HASH_LEN).try_into().unwrap(),
        key: file.read(key_at, key_len),
        value: file.read(key_at + key_len as u64, value_len),
    }
}
