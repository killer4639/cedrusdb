use super::*;
use crate::FANOUT;
use crate::alloc::tests::empty;
use crate::layout::Source;

/// Checks every node's bitmask against its slots, and that each node below the root
/// still branches. Returns the number of nodes.
fn check(file: &impl Source, node: u64, is_root: bool) -> usize {
    let slots: Vec<_> = (0..FANOUT).map(|i| read_slot(file, node, i)).collect();
    let expected: Vec<_> = (0..FANOUT).filter(|&i| slots[i] != Slot::Empty).collect();
    assert_eq!(used_slots(file, node).collect::<Vec<_>>(), expected);

    let children = slots.iter().filter_map(|slot| match slot {
        Slot::Child(child) => Some(*child),
        _ => None,
    });
    let below = children
        .clone()
        .map(|child| check(file, child, false))
        .sum::<usize>();
    assert!(is_root || expected.len() > 1 || children.count() == 1);
    1 + below
}

#[test]
fn bitmasks_match_the_slots() {
    let mut file = empty();
    let root = alloc_node(&mut file);
    let mut seed = 1u64;
    let mut most_nodes = 0;
    for step in 0..4000 {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        let id = (seed >> 33) as usize % 200;
        // Few distinct bytes, so paths are long; at the edges of the mask's words.
        let mut hash = [0; 32];
        for (level, byte) in hash[..5].iter_mut().enumerate() {
            *byte = [0, 63, 64, 255][id >> (2 * level) & 3];
        }
        let key = id.to_le_bytes();
        // Mostly inserts, then mostly deletes, so nodes are freed and reused.
        if (seed >> 50) % 4 == 0 || step / 500 % 2 == 1 {
            remove(&mut file, root, 0, hash, &key);
        } else {
            insert(&mut file, root, 0, hash, &key, b"value", 1);
        }
        most_nodes = most_nodes.max(check(&file, root, true));
    }
    assert!(most_nodes > 20);
}
