//! 256-bit HighwayHash, as used in the paper.

use highway::{HighwayHash, HighwayHasher, Key};

pub const HASH_LEN: usize = 32;

pub type Hash = [u8; HASH_LEN];

pub type Hasher = fn(&[u8]) -> Hash;

/// Stored data depends on this key: changing it makes existing keys unfindable.
const KEY: Key = Key([1, 2, 3, 4]);

pub fn highway_hash(key: &[u8]) -> Hash {
    let lanes = HighwayHasher::new(KEY).hash256(key);
    let mut hash = [0; HASH_LEN];
    for (bytes, lane) in hash.chunks_exact_mut(8).zip(lanes) {
        bytes.copy_from_slice(&lane.to_le_bytes());
    }
    hash
}
