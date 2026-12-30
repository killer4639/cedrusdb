use std::fs;
use std::path::PathBuf;
use std::sync::Barrier;
use std::thread;

use cedrusDB::{Batch, DiskTrie, Hash};

fn clustered(key: &[u8]) -> Hash {
    let mut hash = [0; 32];
    hash[3] = key[0];
    hash
}

fn paths(name: &str) -> (PathBuf, PathBuf) {
    let db = PathBuf::from("target").join(format!("cedrus-batch-{name}-{}", std::process::id()));
    let wal = db.with_extension("wal");
    let _ = fs::remove_file(&db);
    let _ = fs::remove_file(&wal);
    (db, wal)
}

#[test]
fn ordered_changes_reuse_records_and_nodes_across_growth() {
    let (db, wal) = paths("reuse");
    let trie = DiskTrie::open(&db, clustered, 1)
        .unwrap()
        .with_async_writes();
    let mut batch = Batch::new();
    batch.insert(b"a", &[1; 100_000]);
    batch.insert(b"b", b"second");
    batch.delete(b"a");
    batch.insert(b"c", &[3; 80_000]);
    batch.insert(b"b", b"updated");
    batch.delete(b"c");
    batch.insert(b"d", &[4; 90_000]);
    trie.write(batch).unwrap();
    trie.sync().unwrap();
    drop(trie);

    let trie = DiskTrie::open(&db, clustered, 1).unwrap();
    assert_eq!(trie.get(b"a"), None);
    assert_eq!(trie.get(b"b").unwrap(), b"updated");
    assert_eq!(trie.get(b"c"), None);
    assert_eq!(trie.get(b"d").unwrap(), vec![4; 90_000]);
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}

#[test]
fn recovery_takes_the_whole_batch_or_none() {
    let (db, wal) = paths("torn");
    let trie = DiskTrie::open(&db, clustered, 1).unwrap();
    trie.insert(b"old", &[1; 80_000]).unwrap();
    trie.checkpoint().unwrap();
    trie.insert(b"prior", b"ok").unwrap();
    let mut batch = Batch::new();
    batch.insert(b"new", b"value");
    batch.delete(b"old");
    trie.write(batch).unwrap();
    drop(trie);

    let log = fs::read(&wal).unwrap();
    for torn in [true, false] {
        fs::write(&wal, &log[..log.len() - usize::from(torn)]).unwrap();
        let trie = DiskTrie::open(&db, clustered, 1).unwrap();
        assert_eq!(trie.get(b"prior").unwrap(), b"ok");
        assert_eq!(trie.get(b"old"), torn.then(|| vec![1; 80_000]));
        assert_eq!(trie.get(b"new"), (!torn).then(|| b"value".to_vec()));
    }
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}

#[test]
fn readers_never_see_intermediate_values() {
    let (db, wal) = paths("readers");
    let trie = DiskTrie::open(&db, clustered, 1)
        .unwrap()
        .with_async_writes();
    trie.insert(b"a", b"stable").unwrap();
    trie.insert(b"b", b"other").unwrap();
    let start = Barrier::new(4);
    thread::scope(|scope| {
        for _ in 0..3 {
            scope.spawn(|| {
                start.wait();
                for _ in 0..5000 {
                    assert_eq!(trie.get(b"a").unwrap(), b"stable");
                }
            });
        }
        start.wait();
        for _ in 0..100 {
            let mut batch = Batch::new();
            batch.delete(b"a");
            batch.insert(b"a", b"transient");
            batch.insert(b"a", b"stable");
            trie.write(batch).unwrap();
        }
    });
    drop(trie);
    fs::remove_file(db).unwrap();
    fs::remove_file(wal).unwrap();
}
