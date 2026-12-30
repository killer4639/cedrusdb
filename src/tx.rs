//! Pending, non-overlapping ranges of a single transaction.

use std::collections::BTreeMap;

use bumpalo::Bump;

use crate::layout::{Sink, Source};
use crate::mapped::Mapping;

pub struct Write {
    pub offset: u64,
    pub bytes: Vec<u8>,
}

pub struct Tx<'a> {
    file: &'a Mapping,
    writes: BTreeMap<u64, Vec<u8>>,
    /// Keeps assembled reads alive for the lifetime of their borrow.
    scratch: Bump,
}

impl<'a> Tx<'a> {
    pub fn new(file: &'a Mapping) -> Self {
        Tx {
            file,
            writes: BTreeMap::new(),
            scratch: Bump::new(),
        }
    }

    pub fn into_writes(self) -> Vec<Write> {
        self.writes
            .into_iter()
            .map(|(offset, bytes)| Write { offset, bytes })
            .collect()
    }

    fn first_overlap(&self, at: u64) -> u64 {
        match self.writes.range(..=at).next_back() {
            Some((&start, bytes)) if start + bytes.len() as u64 > at => start,
            _ => at,
        }
    }
}

impl Source for Tx<'_> {
    fn read(&self, at: u64, len: usize) -> &[u8] {
        if len == 0 {
            return &[];
        }
        let end = at + len as u64;
        let mut ranges = self.writes.range(self.first_overlap(at)..end).peekable();
        if let Some(&(&start, bytes)) = ranges.peek() {
            if start <= at && end <= start + bytes.len() as u64 {
                return &bytes[(at - start) as usize..(end - start) as usize];
            }
        } else if end <= self.file.len() as u64 {
            return self.file.read(at, len);
        } else if at >= self.file.len() as u64 && len <= 8 {
            return &[0; 8][..len];
        }

        let result = self.scratch.alloc_slice_fill_copy(len, 0u8);
        let mapped = len.min(self.file.len().saturating_sub(at as usize));
        if mapped > 0 {
            result[..mapped].copy_from_slice(self.file.read(at, mapped));
        }
        for (&start, bytes) in ranges {
            let dst = start.saturating_sub(at) as usize;
            let src = at.saturating_sub(start) as usize;
            let n = (len - dst).min(bytes.len() - src);
            result[dst..dst + n].copy_from_slice(&bytes[src..src + n]);
        }
        result
    }
}

impl Sink for Tx<'_> {
    fn write(&mut self, at: u64, bytes: &[u8]) {
        if bytes.is_empty() {
            return;
        }
        let end = at + bytes.len() as u64;
        let start = self.first_overlap(at);
        if let Some(old) = self.writes.get_mut(&start)
            && end <= start + old.len() as u64
        {
            old[(at - start) as usize..(end - start) as usize].copy_from_slice(bytes);
            return;
        }
        let mut merged = Vec::new();
        while let Some((&offset, _)) = self.writes.range(start..end).next() {
            let old = self.writes.remove(&offset).unwrap();
            if offset < at {
                merged.extend_from_slice(&old[..(at - offset) as usize]);
            }

            if offset + old.len() as u64 > end {
                merged.extend_from_slice(bytes);
                merged.extend_from_slice(&old[(end - offset) as usize..]);
                self.writes.insert(start, merged);
                return;
            }
        }
        merged.extend_from_slice(bytes);
        self.writes.insert(start, merged);
    }
}

#[test]
fn reads_span_mapping_pending_writes_and_unmapped_space() {
    use std::fs;
    use std::path::PathBuf;

    let path = PathBuf::from("target").join(format!("cedrus-overlay-{}", std::process::id()));
    fs::write(&path, b"abcdefghij").unwrap();
    let file = Mapping::open(&path).unwrap();
    let mut tx = Tx::new(&file);
    tx.write(1, b"1234");
    tx.write(7, b"XYZW");
    assert_eq!(tx.read(3, 10), b"34fgXYZW\0\0");
    tx.write(3, b"!!!!!!");
    assert_eq!(tx.read(0, 13), b"a12!!!!!!ZW\0\0");
    drop(tx);
    drop(file);
    fs::remove_file(path).unwrap();
}
