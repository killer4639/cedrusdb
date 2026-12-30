use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

use cedrusDB::{DiskTrie, Hash, highway_hash};

/// Keys share long hash prefixes, forcing deep splits and collapses.
fn clustered(key: &[u8]) -> Hash {
    let real = highway_hash(key);
    let mut hash = [0; 32];
    for i in 0..5 {
        hash[i] = real[i] % 3;
    }
    hash
}

fn fresh(name: &str) -> (PathBuf, PathBuf) {
    let db = std::env::temp_dir().join(format!("cedrus-{name}-{}", std::process::id()));
    let mut wal = db.clone().into_os_string();
    wal.push(".wal");
    let wal = PathBuf::from(wal);
    let _ = fs::remove_file(&db);
    let _ = fs::remove_file(&wal);
    (db, wal)
}

#[test]
fn matches_a_hash_map_across_reopens() {
    let (db, wal) = fresh("random");
    let mut model = HashMap::new();
    let mut seed = 1u64;
    for _ in 0..4 {
        let trie = DiskTrie::open(&db, clustered, 2).unwrap();
        for _ in 0..500 {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
            let key = format!("key{}", (seed >> 32) % 150).into_bytes();
            if (seed >> 20) % 3 == 0 {
                trie.delete(&key).unwrap();
                model.remove(&key);
            } else {
                let value = vec![seed as u8; (seed >> 8) as usize % 200];
                trie.insert(&key, &value).unwrap();
                model.insert(key, value);
            }
        }
        for i in 0..150 {
            let key = format!("key{i}").into_bytes();
            assert_eq!(trie.get(&key).as_ref(), model.get(&key));
        }
    }
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}

/// The key's first two bytes are the first two hash bytes.
fn literal(key: &[u8]) -> Hash {
    let mut hash = [0; 32];
    hash[..2].copy_from_slice(&key[..2]);
    hash
}

/// A new node writes only its filled slots, but all of them must be inside the file.
#[test]
fn lookups_never_read_past_the_file() {
    let (db, wal) = fresh("growth");
    let trie = DiskTrie::open(&db, literal, 1).unwrap();
    for n in 0..=255 {
        trie.insert(&[n, 0], b"v").unwrap();
        trie.insert(&[n, 1], b"v").unwrap();
        assert_eq!(trie.get(&[n, 255]), None);
    }
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}

#[test]
fn freed_space_is_reused() {
    let (db, wal) = fresh("reuse");
    let trie = DiskTrie::open(&db, clustered, 1).unwrap();
    let mut first_round = 0;
    for round in 0..6 {
        for i in 0..200 {
            trie.insert(format!("k{i}").as_bytes(), &[round; 100])
                .unwrap();
        }
        for i in 0..200 {
            let key = format!("k{i}");
            assert_eq!(trie.get(key.as_bytes()), Some(vec![round; 100]));
            trie.delete(key.as_bytes()).unwrap();
        }
        let len = fs::metadata(&db).unwrap().len();
        if round == 0 {
            first_round = len;
        }
        assert_eq!(len, first_round);
    }
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}

#[test]
fn synced_async_writes_survive_a_crash() {
    let (db, wal) = fresh("async");
    let trie = DiskTrie::open(&db, highway_hash, 2).unwrap();
    // Room for the writes below: growing the file would checkpoint them.
    trie.insert(b"filler", &[0; 300_000]).unwrap();
    trie.checkpoint().unwrap();
    drop(trie);
    let checkpointed = fs::read(&db).unwrap();

    let trie = DiskTrie::open(&db, highway_hash, 2)
        .unwrap()
        .with_async_writes();
    for i in 0..100 {
        trie.insert(format!("k{i}").as_bytes(), b"v").unwrap();
    }
    trie.sync().unwrap();
    // The log as a crash right now would leave it; dropping would flush more.
    let log = fs::read(&wal).unwrap();
    drop(trie);
    fs::write(&db, checkpointed).unwrap();
    fs::write(&wal, log).unwrap();

    let trie = DiskTrie::open(&db, highway_hash, 2)
        .unwrap()
        .with_async_writes();
    for i in 0..100 {
        assert_eq!(trie.get(format!("k{i}").as_bytes()), Some(b"v".to_vec()));
    }
    // Enough to fill the log, so it is checkpointed along the way. No `sync`: closing
    // flushes too.
    for i in 0..2000 {
        trie.insert(format!("big{i}").as_bytes(), &[7; 4096])
            .unwrap();
    }
    drop(trie);
    let trie = DiskTrie::open(&db, highway_hash, 2).unwrap();
    for i in 0..2000 {
        assert_eq!(trie.get(format!("big{i}").as_bytes()), Some(vec![7; 4096]));
    }
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}

#[test]
fn log_restores_lost_pages_and_ignores_a_torn_entry() {
    let (db, wal) = fresh("crash");
    let trie = DiskTrie::open(&db, highway_hash, 1).unwrap();
    trie.insert(b"old", b"1").unwrap();
    // Growing the file checkpoints it, so leave enough room for everything below.
    trie.insert(b"filler", &[0; 300_000]).unwrap();
    trie.checkpoint().unwrap();
    drop(trie);
    let checkpointed = fs::read(&db).unwrap();

    let trie = DiskTrie::open(&db, highway_hash, 1).unwrap();
    for i in 0..100 {
        trie.insert(format!("k{i}").as_bytes(), b"v").unwrap();
    }
    trie.delete(b"old").unwrap();
    trie.insert(b"torn", b"v").unwrap();
    drop(trie);

    assert_eq!(fs::metadata(&db).unwrap().len(), checkpointed.len() as u64);

    // As if no page reached disk after the checkpoint, and the last append was cut short.
    fs::write(&db, checkpointed).unwrap();
    let log = fs::read(&wal).unwrap();
    fs::write(&wal, &log[..log.len() - 3]).unwrap();

    let trie = DiskTrie::open(&db, highway_hash, 1).unwrap();
    for i in 0..100 {
        assert_eq!(trie.get(format!("k{i}").as_bytes()), Some(b"v".to_vec()));
    }
    assert_eq!(trie.get(b"old"), None);
    assert_eq!(trie.get(b"torn"), None);
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}
