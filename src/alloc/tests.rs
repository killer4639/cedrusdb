use super::*;
use crate::layout::{Header, Source};

#[derive(Default)]
pub struct Memory(Vec<u8>);

impl Source for Memory {
    fn read(&self, at: u64, len: usize) -> &[u8] {
        const ZEROS: [u8; 8] = [0; 8];
        self.0
            .get(at as usize..at as usize + len)
            .unwrap_or_else(|| &ZEROS[..len])
    }
}

impl Sink for Memory {
    fn write(&mut self, at: u64, bytes: &[u8]) {
        let end = at as usize + bytes.len();
        self.0.resize(self.0.len().max(end), 0);
        self.0[at as usize..end].copy_from_slice(bytes);
    }
}

pub fn empty() -> Memory {
    let mut file = Memory::default();
    let header = Header {
        sluggishness: 1,
        root: 0,
        end: HEADER_SIZE as u64,
    };
    write_header(&mut file, &header);
    file
}

/// Walks every block, checking the tags agree and no two holes touch, and returns the
/// number of holes.
fn check(file: &Memory) -> u64 {
    let end = read_header(file).unwrap().end;
    let (mut block, mut found, mut after_hole) = (HEADER_SIZE as u64, 0, false);
    while block < end {
        let (size, state) = read_tag(file, block);
        assert_eq!(read_u64(file, block + size - 8), size, "footer of {block}");
        if state != USED {
            assert!(!after_hole, "unmerged holes at {block}");
            assert_eq!(holes::get(file, state as u64), (block, size));
            found += 1;
        }
        after_hole = state != USED;
        block += size;
    }
    assert_eq!(block, end);
    assert_eq!(holes::count(file), found);
    found
}

#[test]
fn freed_neighbours_merge() {
    let mut file = empty();
    let blocks = [0; 4].map(|_| alloc(&mut file, 48));
    free(&mut file, blocks[0]);
    free(&mut file, blocks[2]);
    assert_eq!(check(&file), 2);
    // Both sides are holes, so three blocks become one.
    free(&mut file, blocks[1]);
    assert_eq!(check(&file), 1);
    assert_eq!(holes::get(&file, 0).1, 3 * 64);
    // Which now holds a request none of them could.
    assert_eq!(alloc(&mut file, 3 * 64 - 16), blocks[0]);
    assert_eq!(check(&file), 0);
}

#[test]
fn random_use_keeps_blocks_consistent() {
    let mut file = empty();
    let mut live: Vec<(u64, Vec<u8>)> = Vec::new();
    let mut nodes = Vec::new();
    let mut seed = 1u64;
    let mut random = |limit: usize| {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        (seed >> 33) as usize % limit
    };
    for step in 0..3000 {
        match random(10) {
            0 => nodes.push(alloc_node(&mut file)),
            1 if !nodes.is_empty() => {
                free_node(&mut file, nodes.swap_remove(random(nodes.len())));
            }
            2..=5 if !live.is_empty() => {
                let (at, bytes) = live.swap_remove(random(live.len()));
                assert_eq!(file.read(at, bytes.len()), bytes, "block was overwritten");
                free(&mut file, at);
            }
            _ => {
                let bytes = vec![step as u8; 48 + random(400)];
                let at = alloc(&mut file, bytes.len());
                file.write(at, &bytes);
                live.push((at, bytes));
            }
        }
        check(&file);
    }
    for (at, _) in live.drain(..) {
        free(&mut file, at);
    }
    check(&file);
}
