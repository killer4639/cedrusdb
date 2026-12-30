//! Space management, following CedrusDB. Records and holes carry their size at both
//! ends, so a freed record merges with its neighbours, and holes are reused next-fit.
//! Nodes are all one size, so freed ones just go on a stack and are never merged.

use crate::holes::{self, TAGS, UNTRACKED, USED, read_tag, write_tags};
use crate::layout::{
    ALIGN, HEADER_SIZE, LOCK_AT, NODE_SIZE, RECORD_HEADER_SIZE, Sink, read_header, read_u64,
    write_header,
};

const FREE_NODE_AT: u64 = 32;
const CURSOR_AT: u64 = 48;
/// A leftover smaller than the smallest record block is not worth splitting off.
const MIN_HOLE: u64 = TAGS + RECORD_HEADER_SIZE as u64;

/// Reserves at least `size` bytes, next-fit from the holes or else from the end of the
/// file. A reused block still holds old bytes, so the caller must write all it will read.
pub fn alloc(file: &mut impl Sink, size: usize) -> u64 {
    let need = size.next_multiple_of(ALIGN) as u64 + TAGS;
    let count = holes::count(file);
    let cursor = read_u64(file, CURSOR_AT);
    for step in 0..count {
        let index = (cursor + step) % count;
        let (block, mut size) = holes::get(file, index);
        if size < need {
            continue;
        }
        if size - need >= MIN_HOLE {
            holes::set(file, index, block + need, size - need);
            size = need;
        } else {
            holes::remove(file, index);
        }
        file.write(CURSOR_AT, &index.to_le_bytes());
        write_tags(file, block, size, USED);
        return block + 8;
    }
    extend(file, need)
}

/// Gives back a block from `alloc`, merging it with any hole on either side.
pub fn free(file: &mut impl Sink, payload: u64) {
    let mut block = payload - 8;
    let (mut size, _) = read_tag(file, block);
    let end = read_header(file).expect("file has no header").end;

    let after = block + size;
    if after < end {
        let (next_size, state) = read_tag(file, after);
        if state != USED && fits(size + next_size) {
            untrack(file, state);
            size += next_size;
        }
    }
    if block > HEADER_SIZE as u64 {
        // The footer just before this block gives where the previous one starts.
        let previous = block - read_u64(file, block - 8);
        let (previous_size, state) = read_tag(file, previous);
        if state != USED && fits(size + previous_size) {
            untrack(file, state);
            (block, size) = (previous, size + previous_size);
        }
    }
    holes::push(file, block, size);
}

/// Reserves a node with every slot `Empty`.
pub fn alloc_node(file: &mut impl Sink) -> u64 {
    let node = read_u64(file, FREE_NODE_AT);
    if node == 0 {
        // Space past the end has never been written, so it is already zero.
        return extend(file, NODE_SIZE as u64 + TAGS);
    }
    let next = read_u64(file, node);
    file.write(FREE_NODE_AT, &next.to_le_bytes());
    // Slots and bitmask, but not the lock: the thread that freed this node may not have released it yet.
    file.write(node, &[0; LOCK_AT]);
    node
}

pub fn free_node(file: &mut impl Sink, node: u64) {
    let head = read_u64(file, FREE_NODE_AT);
    file.write(node, &head.to_le_bytes());
    file.write(FREE_NODE_AT, &node.to_le_bytes());
}

fn extend(file: &mut impl Sink, size: u64) -> u64 {
    let mut header = read_header(file).expect("file has no header");
    let block = header.end;
    header.end += size;
    write_header(file, &header);
    write_tags(file, block, size, USED);
    block + 8
}

/// Tags hold 32-bit sizes.
fn fits(size: u64) -> bool {
    size <= u32::MAX as u64
}

fn untrack(file: &mut impl Sink, state: u32) {
    if state != UNTRACKED {
        holes::remove(file, state as u64);
    }
}

#[cfg(test)]
pub mod tests;
