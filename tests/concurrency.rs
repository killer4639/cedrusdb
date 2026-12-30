use std::fs;
use std::thread;

use cedrusDB::{DiskTrie, Hash, highway_hash};

/// Keys share long hash prefixes, so threads meet in the same nodes.
fn clustered(key: &[u8]) -> Hash {
    let real = highway_hash(key);
    let mut hash = [0; 32];
    for i in 0..5 {
        hash[i] = real[i] % 3;
    }
    hash
}

#[test]
fn threads_can_read_and_write_at_once() {
    let db = std::env::temp_dir().join(format!("cedrus-threads-{}", std::process::id()));
    let mut wal = db.clone().into_os_string();
    wal.push(".wal");
    let _ = fs::remove_file(&db);
    let _ = fs::remove_file(&wal);

    let trie = DiskTrie::open(&db, clustered, 2).unwrap();
    for i in 0..50 {
        trie.insert(format!("stable{i}").as_bytes(), b"s").unwrap();
    }

    thread::scope(|scope| {
        for t in 0..6 {
            let trie = &trie;
            scope.spawn(move || {
                for round in 0..8 {
                    // Each thread owns its keys, so it knows what it must read back.
                    for i in 0..20 {
                        let key = format!("t{t}-{i}");
                        let value = vec![round; 20 + i * 7];
                        trie.insert(key.as_bytes(), &value).unwrap();
                        assert_eq!(trie.get(key.as_bytes()), Some(value));
                    }
                    for i in (0..20).filter(|i| round < 7 || i % 2 == 0) {
                        let key = format!("t{t}-{i}");
                        trie.delete(key.as_bytes()).unwrap();
                        assert_eq!(trie.get(key.as_bytes()), None);
                    }
                }
            });
        }
        for _ in 0..3 {
            scope.spawn(|| {
                for i in 0..20_000 {
                    let key = format!("stable{}", i % 50);
                    assert_eq!(trie.get(key.as_bytes()), Some(b"s".to_vec()));
                }
            });
        }
        scope.spawn(|| {
            for _ in 0..20 {
                trie.checkpoint().unwrap();
            }
        });
    });

    drop(trie);
    let trie = DiskTrie::open(&db, clustered, 2).unwrap();
    for t in 0..6 {
        for i in 0..20 {
            let expected = (i % 2 == 1).then(|| vec![7; 20 + i * 7]);
            assert_eq!(trie.get(format!("t{t}-{i}").as_bytes()), expected);
        }
    }
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}
