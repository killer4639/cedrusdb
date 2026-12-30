//! The three ways of walking down the trie with the locks inside its nodes. Locks are
//! always taken from the root downwards.

use parking_lot::{RwLockReadGuard, RwLockUpgradableReadGuard, RwLockWriteGuard};

use crate::hash::Hash;
use crate::layout::{Slot, read_slot};
use crate::mapped::Mapping;

/// Where a walk stopped: the node and depth whose slot for the hash is not a child.
pub struct Leaf<G> {
    pub node: u64,
    pub depth: usize,
    pub _guard: G,
}

/// For lookups: hand over hand, holding at most two read locks.
pub fn read<'a>(file: &'a Mapping, root: u64, hash: &Hash) -> Leaf<RwLockReadGuard<'a, ()>> {
    let (mut node, mut depth) = (root, 0);
    let mut guard = file.lock(node).read();
    while let Slot::Child(child) = read_slot(file, node, hash[depth] as usize) {
        // The child is locked before the assignment releases the parent.
        guard = file.lock(child).read();
        (node, depth) = (child, depth + 1);
    }
    Leaf {
        node,
        depth,
        _guard: guard,
    }
}

/// For inserts: passes through as a reader and write-locks only the last node.
pub fn write_leaf<'a>(file: &'a Mapping, root: u64, hash: &Hash) -> Leaf<RwLockWriteGuard<'a, ()>> {
    let (mut node, mut depth) = (root, 0);
    let mut guard = file.lock(node).upgradable_read();
    while let Slot::Child(child) = read_slot(file, node, hash[depth] as usize) {
        let parent = RwLockUpgradableReadGuard::downgrade(guard);
        guard = file.lock(child).upgradable_read();
        drop(parent);
        (node, depth) = (child, depth + 1);
    }
    // Only the upgradable holder can change the slot, so it is still not a child.
    let guard = RwLockUpgradableReadGuard::upgrade(guard);
    Leaf {
        node,
        depth,
        _guard: guard,
    }
}

/// For deletes, which may remove nodes: write-locks the whole path.
pub fn write_path<'a>(file: &'a Mapping, root: u64, hash: &Hash) -> Vec<RwLockWriteGuard<'a, ()>> {
    let (mut node, mut depth) = (root, 0);
    let mut guards = vec![file.lock(node).write()];
    while let Slot::Child(child) = read_slot(file, node, hash[depth] as usize) {
        guards.push(file.lock(child).write());
        (node, depth) = (child, depth + 1);
    }
    guards
}
