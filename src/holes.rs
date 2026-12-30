//! Block tags and the array of hole descriptors.
//!
//! ```text
//! block:      size 4 | state 4 | payload | size 4 | unused 4
//! state:      in use, or a hole's descriptor index, or a hole with no descriptor
//! descriptor: hole offset 8 | hole size 8
//! ```
//!
//! Descriptors form an unsorted array, split into chunks whose offsets are listed in
//! the header. A chunk is a node with descriptors in place of its slots.

use crate::alloc::alloc_node;
use crate::layout::{HEADER_SIZE, SLOTS_SIZE, Sink, Source, read_u64};

/// Header and footer.
pub const TAGS: u64 = 16;
pub const USED: u32 = u32::MAX;
/// A hole left out of a full array. It is still merged with its neighbours.
pub const UNTRACKED: u32 = u32::MAX - 1;

const COUNT_AT: u64 = 40;
const DIRECTORY_AT: u64 = 56;
const DESCRIPTOR: u64 = 16;
const PER_CHUNK: u64 = SLOTS_SIZE as u64 / DESCRIPTOR;
const CAPACITY: u64 = (HEADER_SIZE as u64 - DIRECTORY_AT) / 8 * PER_CHUNK;

/// Returns the size and state of the block starting at `block`.
pub fn read_tag(file: &(impl Source + ?Sized), block: u64) -> (u64, u32) {
    let raw = read_u64(file, block);
    (raw & u32::MAX as u64, (raw >> 32) as u32)
}

/// Writes a block's header and footer.
pub fn write_tags(file: &mut impl Sink, block: u64, size: u64, state: u32) {
    write_state(file, block, size, state);
    file.write(block + size - 8, &size.to_le_bytes());
}

fn write_state(file: &mut impl Sink, block: u64, size: u64, state: u32) {
    let raw = size | (state as u64) << 32;
    file.write(block, &raw.to_le_bytes());
}

pub fn count(file: &(impl Source + ?Sized)) -> u64 {
    read_u64(file, COUNT_AT)
}

fn set_count(file: &mut impl Sink, count: u64) {
    file.write(COUNT_AT, &count.to_le_bytes());
}

fn position(file: &(impl Source + ?Sized), index: u64) -> u64 {
    let chunk = read_u64(file, DIRECTORY_AT + index / PER_CHUNK * 8);
    chunk + index % PER_CHUNK * DESCRIPTOR
}

/// Returns the offset and size of hole number `index`.
pub fn get(file: &(impl Source + ?Sized), index: u64) -> (u64, u64) {
    let bytes = file.read(position(file, index), DESCRIPTOR as usize);
    let (block, size) = bytes.split_at(8);
    (
        u64::from_le_bytes(block.try_into().unwrap()),
        u64::from_le_bytes(size.try_into().unwrap()),
    )
}

/// Points descriptor `index` at a hole, and the hole back at it.
pub fn set(file: &mut impl Sink, index: u64, block: u64, size: u64) {
    let mut bytes = [0; DESCRIPTOR as usize];
    bytes[..8].copy_from_slice(&block.to_le_bytes());
    bytes[8..].copy_from_slice(&size.to_le_bytes());
    let at = position(file, index);
    file.write(at, &bytes);
    write_tags(file, block, size, index as u32);
}

/// Records a new hole.
pub fn push(file: &mut impl Sink, block: u64, size: u64) {
    let index = count(file);
    if index == CAPACITY {
        write_tags(file, block, size, UNTRACKED);
        return;
    }
    let entry = DIRECTORY_AT + index / PER_CHUNK * 8;
    if read_u64(file, entry) == 0 {
        // Chunks are kept for reuse once allocated.
        let chunk = alloc_node(file);
        file.write(entry, &chunk.to_le_bytes());
    }
    set(file, index, block, size);
    set_count(file, index + 1);
}

/// Forgets descriptor `index` by moving the last one into its place.
pub fn remove(file: &mut impl Sink, index: u64) {
    let last = count(file) - 1;
    if index != last {
        let (block, size) = get(file, last);
        set(file, index, block, size);
    }
    set_count(file, last);
}
