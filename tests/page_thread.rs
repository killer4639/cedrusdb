use std::fs;
use std::path::{Path, PathBuf};

use cedrusDB::{DiskTrie, highway_hash};

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut path = path.as_os_str().to_owned();
    path.push(suffix);
    path.into()
}

/// Paths of the database, its log, and its old log.
fn fresh(name: &str) -> [PathBuf; 3] {
    let db = std::env::temp_dir().join(format!("cedrus-pages-{name}-{}", std::process::id()));
    let paths = [
        db.clone(),
        with_suffix(&db, ".wal"),
        with_suffix(&db, ".wal.old"),
    ];
    remove(&paths);
    paths
}

fn remove(paths: &[PathBuf]) {
    for path in paths {
        let _ = fs::remove_file(path);
    }
}

#[test]
fn full_logs_are_emptied_while_the_database_is_in_use() {
    let paths = fresh("busy");
    let trie = DiskTrie::open(&paths[0], highway_hash, 2)
        .unwrap()
        .with_async_writes();
    let value = |round: usize, i: usize| vec![(round * 7 + i) as u8; 4000];
    let mut written = 0;
    for round in 0..40 {
        for i in 0..300 {
            let key = format!("k{i}");
            if round > 0 {
                assert_eq!(trie.get(key.as_bytes()), Some(value(round - 1, i)));
            }
            trie.insert(key.as_bytes(), &value(round, i)).unwrap();
            written += 4000;
        }
    }
    drop(trie);

    assert!(fs::metadata(&paths[1]).unwrap().len() < written / 2);
    assert!(!paths[2].exists());
    let trie = DiskTrie::open(&paths[0], highway_hash, 2).unwrap();
    for i in 0..300 {
        assert_eq!(trie.get(format!("k{i}").as_bytes()), Some(value(39, i)));
    }
    drop(trie);
    remove(&paths);
}

/// A crash while the page thread was writing leaves both logs.
#[test]
fn recovery_replays_the_old_log_before_the_new_one() {
    let paths = fresh("crash");
    let [db, wal, old] = &paths;
    let trie = DiskTrie::open(db, highway_hash, 1).unwrap();
    // Growing the file would checkpoint it, so leave room for everything below.
    trie.insert(b"filler", &[0; 300_000]).unwrap();
    trie.checkpoint().unwrap();
    drop(trie);
    let before = fs::read(db).unwrap();

    let trie = DiskTrie::open(db, highway_hash, 1).unwrap();
    for round in 0..10u8 {
        for i in 0..20 {
            trie.insert(format!("k{i}").as_bytes(), &[round; 50])
                .unwrap();
        }
    }
    drop(trie);
    let log = fs::read(wal).unwrap();
    let mut split = 0;
    for _ in 0..105 {
        let len = u32::from_le_bytes(log[split..split + 4].try_into().unwrap());
        split += 12 + len as usize;
    }

    fs::write(db, &before).unwrap();
    fs::write(old, &log[..split]).unwrap();
    fs::write(wal, &log[split..]).unwrap();
    let trie = DiskTrie::open(db, highway_hash, 1).unwrap();
    for i in 0..20 {
        assert_eq!(trie.get(format!("k{i}").as_bytes()), Some(vec![9; 50]));
    }
    drop(trie);
    assert!(!old.exists());

    // The new log builds on the old one, so it cannot be replayed after a gap.
    fs::write(db, &before).unwrap();
    fs::write(old, &log[..split - 1]).unwrap();
    fs::write(wal, &log[split..]).unwrap();
    assert!(DiskTrie::open(db, highway_hash, 1).is_err());
    remove(&paths);
}
