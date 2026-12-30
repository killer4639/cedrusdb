//! The database file, mapped copy-on-write. Changes to memory stay private; the file
//! changes only through `PageFile`, with data that is already in the log.

use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;

use memmap2::{MmapMut, MmapOptions};
use parking_lot::RwLock;

use crate::layout::{ALIGN, HEADER_SIZE, LOCK_AT, Source};

/// Protects a node's slots and the lists hanging from them.
pub type NodeLock = RwLock<()>;

// `Mapping::lock` relies on eight zero bytes being an unlocked lock.
// SAFETY: `transmute` checks the size, and any bytes are a valid `u64`.
const _: () = assert!(unsafe { std::mem::transmute::<NodeLock, u64>(RwLock::new(())) } == 0);
const _: () = assert!(align_of::<NodeLock>() <= ALIGN);

pub struct Mapping {
    file: File,
    /// Owns the memory behind `ptr`. `None` only while the file is being resized.
    map: Option<MmapMut>,
    ptr: *mut u8,
    len: usize,
}

// SAFETY: memory is reached only through `ptr`, and the trie's locks keep any range
// from being written while another thread uses it.
unsafe impl Send for Mapping {}
unsafe impl Sync for Mapping {}

impl Mapping {
    /// Opens or creates the file, locking it against other users of this type.
    pub fn open(path: &Path) -> io::Result<Self> {
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(path)?;
        file.try_lock()?;
        let mut mapping = Mapping {
            file,
            map: None,
            ptr: std::ptr::null_mut(),
            len: 0,
        };
        mapping.remap()?;
        Ok(mapping)
    }

    pub fn len(&self) -> usize {
        self.len
    }

    /// Changes the private memory only.
    ///
    /// # Safety
    /// No other thread may be reading or writing this range.
    pub unsafe fn write(&self, at: u64, bytes: &[u8]) {
        let at = at as usize;
        assert!(at + bytes.len() <= self.len, "write past the mapping");
        // SAFETY: in bounds, and the caller has exclusive use of the range.
        unsafe {
            self.ptr
                .add(at)
                .copy_from_nonoverlapping(bytes.as_ptr(), bytes.len())
        }
    }

    /// The lock inside the node at offset `node`.
    pub fn lock(&self, node: u64) -> &NodeLock {
        let at = node as usize + LOCK_AT;
        assert!(at + size_of::<NodeLock>() <= self.len && at.is_multiple_of(ALIGN));
        // SAFETY: in bounds and aligned, and valid because it started as zero and only
        // the lock itself changes it. Remapping needs `&mut self`, so no guard outlives
        // the memory.
        unsafe { &*self.ptr.add(at).cast() }
    }

    /// Another handle to the file, sharing its lock.
    pub fn file(&self) -> io::Result<File> {
        self.file.try_clone()
    }

    /// Extends the file with zeros and maps it again, discarding private changes. The
    /// caller must have written them to the file first.
    pub fn grow(&mut self, needed: usize) -> io::Result<()> {
        let mut new_len = self.len.max(HEADER_SIZE);
        while new_len < needed {
            new_len *= 2;
        }
        // Windows cannot resize a file while it is mapped.
        self.unmap();
        let resized = self.file.set_len(new_len as u64);
        let resized = resized.and_then(|()| self.file.sync_all());
        self.remap()?;
        resized
    }

    /// Maps the file again, which frees the private pages.
    pub fn remap(&mut self) -> io::Result<()> {
        self.unmap();
        // SAFETY: the file lock keeps other `Mapping`s away. Nothing may truncate the
        // file by other means while it is open.
        let mut map = unsafe { MmapOptions::new().map_copy(&self.file)? };
        self.ptr = map.as_mut_ptr();
        self.len = map.len();
        self.map = Some(map);
        Ok(())
    }

    fn unmap(&mut self) {
        self.len = 0;
        self.map = None;
    }
}

impl Source for Mapping {
    fn read(&self, at: u64, len: usize) -> &[u8] {
        let at = at as usize;
        assert!(at + len <= self.len, "read past the mapping");
        // SAFETY: in bounds, and the caller's lock keeps writers off this range.
        unsafe { std::slice::from_raw_parts(self.ptr.add(at), len) }
    }
}
