//! Changes to the tree's shape: splitting full lists and collapsing nodes.
//! A slot is located by its node's offset, its index, and that node's depth.

use crate::alloc::{alloc, alloc_node, free_node};
use crate::hash::Hash;
use crate::layout::{
    Record, Sink, Slot, read_record, read_slot, record_size, used_slots, write_next, write_record,
    write_slot,
};
use crate::list;

pub fn insert(
    file: &mut impl Sink,
    mut node: u64,
    mut depth: usize,
    hash: Hash,
    key: &[u8],
    value: &[u8],
    sluggishness: usize,
) {
    let offset = alloc(file, record_size(key.len(), value.len()));
    let next = loop {
        match read_slot(file, node, hash[depth] as usize) {
            Slot::Child(child) => (node, depth) = (child, depth + 1),
            Slot::List(head) => break list::remove(file, head, key),
            Slot::Empty => break 0,
        }
    };
    write_record(
        file,
        offset,
        &Record {
            next,
            hash,
            key,
            value,
        },
    );
    let index = hash[depth] as usize;
    write_slot(file, node, index, Slot::List(offset));
    split(file, node, index, depth, sluggishness);
}

/// Turns a list with more than `sluggishness` distinct hashes into a child node,
/// repeating on the new lists. Records are relinked, not copied.
fn split(file: &mut impl Sink, node: u64, index: usize, depth: usize, sluggishness: usize) {
    let Slot::List(head) = read_slot(file, node, index) else {
        return;
    };
    if list::distinct_hashes(file, head) <= sluggishness {
        return;
    }

    let child = alloc_node(file);
    let mut at = head;
    while at != 0 {
        let record = read_record(file, at);
        let (next, i) = (record.next, record.hash[depth + 1] as usize);
        let child_head = match read_slot(file, child, i) {
            Slot::List(head) => head,
            _ => 0,
        };
        write_next(file, at, child_head);
        write_slot(file, child, i, Slot::List(at));
        at = next;
    }
    for i in used_slots(file, child) {
        split(file, child, i, depth + 1, sluggishness);
    }
    write_slot(file, node, index, Slot::Child(child));
}

/// Removes `key` from the subtree under a slot, collapsing nodes while returning.
pub fn remove(file: &mut impl Sink, node: u64, depth: usize, hash: Hash, key: &[u8]) {
    let index = hash[depth] as usize;
    match read_slot(file, node, index) {
        Slot::Empty => {}
        Slot::List(head) => match list::remove(file, head, key) {
            0 => write_slot(file, node, index, Slot::Empty),
            new_head if new_head != head => {
                write_slot(file, node, index, Slot::List(new_head));
            }
            _ => {}
        },
        Slot::Child(child) => {
            remove(file, child, depth + 1, hash, key);
            collapse(file, node, index);
        }
    }
}

/// Replaces a child node that no longer branches: with `Empty`, or with its only list.
fn collapse(file: &mut impl Sink, node: u64, index: usize) {
    let Slot::Child(child) = read_slot(file, node, index) else {
        return;
    };
    let mut occupied = used_slots(file, child).map(|i| read_slot(file, child, i));
    let replacement = match (occupied.next(), occupied.next()) {
        (None, _) => Slot::Empty,
        (Some(only @ Slot::List(_)), None) => only,
        _ => return,
    };
    write_slot(file, node, index, replacement);
    free_node(file, child);
}

#[cfg(test)]
mod tests;
