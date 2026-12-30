//! The write-ahead log: a physical redo log with one entry per transaction.
//!
//! ```text
//! entry: payload_len 4 | checksum 8 | payload
//! payload: repeated (offset 8 | size 4 | bytes)
//! ```
//!
//! A full log is renamed to `<name>.old` and a new one started, so entries can be added
//! while the old ones are written to the database file. Recovery replays old, then new.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Read as _, Seek as _, SeekFrom, Write as _};
use std::path::{Path, PathBuf};

use crate::hash::highway_hash;
use crate::tx::Write;

const ENTRY_HEADER: usize = 12;

pub struct Wal {
    file: File,
    len: u64,
    path: PathBuf,
    /// Left by a crash, until `clear`.
    old: Option<OldLog>,
}

/// A full log, whose entries are all on disk.
pub struct OldLog {
    file: File,
    path: PathBuf,
}

impl Wal {
    pub fn open(path: &Path) -> io::Result<Self> {
        let old_path = old_path(path);
        let old = match OpenOptions::new().read(true).write(true).open(&old_path) {
            Ok(file) => Some(OldLog {
                file,
                path: old_path,
            }),
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(error) => return Err(error),
        };
        let file = create(path)?;
        let len = file.metadata()?.len();
        Ok(Wal {
            file,
            len,
            path: path.to_owned(),
            old,
        })
    }

    pub fn len(&self) -> u64 {
        self.len
    }

    /// Returns once the encoded entries are on disk.
    pub fn append(&mut self, entries: &[u8]) -> io::Result<()> {
        self.file.seek(SeekFrom::Start(self.len))?;
        self.file.write_all(entries)?;
        self.file.sync_data()?;
        self.len += entries.len() as u64;
        Ok(())
    }

    /// Returns the complete entries, stopping at the first torn or corrupt one.
    pub fn entries(&mut self) -> io::Result<Vec<Vec<Write>>> {
        let mut entries = match &mut self.old {
            Some(old) => old.entries()?,
            None => Vec::new(),
        };
        entries.extend(read_entries(&mut self.file)?.0);
        Ok(entries)
    }

    pub fn clear(&mut self) -> io::Result<()> {
        // Old first: replaying it without the newer entries would undo them.
        if let Some(old) = self.old.take() {
            old.discard()?;
        }
        self.file.set_len(0)?;
        self.file.sync_all()?;
        self.len = 0;
        Ok(())
    }

    /// Starts an empty log and returns the full one. The previous `OldLog` must have
    /// been discarded.
    pub fn rotate(&mut self) -> io::Result<OldLog> {
        if self.file.metadata()?.len() != self.len {
            return Err(io::Error::other("an append to the log failed"));
        }
        let old_path = old_path(&self.path);
        fs::rename(&self.path, &old_path)?;
        let file = std::mem::replace(&mut self.file, create(&self.path)?);
        self.len = 0;
        Ok(OldLog {
            file,
            path: old_path,
        })
    }
}

impl OldLog {
    pub fn entries(&mut self) -> io::Result<Vec<Vec<Write>>> {
        let (entries, complete) = read_entries(&mut self.file)?;
        // Newer entries build on these, so a gap cannot be skipped.
        if !complete {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "damaged log"));
        }
        Ok(entries)
    }

    /// Call once the entries are in the database file, on disk.
    pub fn discard(self) -> io::Result<()> {
        // Emptied first, because a crash could bring a deleted file back.
        self.file.set_len(0)?;
        self.file.sync_all()?;
        drop(self.file);
        let _ = fs::remove_file(self.path);
        Ok(())
    }
}

fn old_path(path: &Path) -> PathBuf {
    let mut old = path.as_os_str().to_owned();
    old.push(".old");
    old.into()
}

fn create(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)?;
    // On Unix a new or renamed file survives a crash only once its directory is synced.
    #[cfg(unix)]
    {
        let parent = path.parent().filter(|p| !p.as_os_str().is_empty());
        File::open(parent.unwrap_or(Path::new(".")))?.sync_all()?;
    }
    Ok(file)
}

/// The entries up to the first torn or corrupt one, and whether that was all of them.
fn read_entries(file: &mut File) -> io::Result<(Vec<Vec<Write>>, bool)> {
    let mut log = Vec::new();
    file.seek(SeekFrom::Start(0))?;
    file.read_to_end(&mut log)?;

    let mut entries = Vec::new();
    let mut rest = &log[..];
    while let Some((header, body)) = rest.split_at_checked(ENTRY_HEADER) {
        let len = u32::from_le_bytes(header[..4].try_into().unwrap()) as usize;
        let Some((payload, next)) = body.split_at_checked(len) else {
            break;
        };
        if header[4..] != checksum(payload) {
            break;
        }
        entries.push(decode(payload));
        rest = next;
    }
    Ok((entries, rest.is_empty()))
}

/// Builds the entry for one change.
pub fn encode(writes: &[Write]) -> io::Result<Vec<u8>> {
    let mut entry = vec![0; ENTRY_HEADER];
    for write in writes {
        entry.extend_from_slice(&write.offset.to_le_bytes());
        entry.extend_from_slice(&length(write.bytes.len())?.to_le_bytes());
        entry.extend_from_slice(&write.bytes);
    }
    let payload_len = length(entry.len() - ENTRY_HEADER)?;
    let checksum = checksum(&entry[ENTRY_HEADER..]);
    entry[..4].copy_from_slice(&payload_len.to_le_bytes());
    entry[4..ENTRY_HEADER].copy_from_slice(&checksum);
    Ok(entry)
}

fn length(len: usize) -> io::Result<u32> {
    u32::try_from(len).map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "entry too large"))
}

fn checksum(payload: &[u8]) -> [u8; 8] {
    highway_hash(payload)[..8].try_into().unwrap()
}

/// `payload` has passed its checksum, so it is well formed.
fn decode(mut payload: &[u8]) -> Vec<Write> {
    let mut writes = Vec::new();
    while !payload.is_empty() {
        let offset = u64::from_le_bytes(payload[..8].try_into().unwrap());
        let size = u32::from_le_bytes(payload[8..12].try_into().unwrap()) as usize;
        writes.push(Write {
            offset,
            bytes: payload[12..12 + size].to_vec(),
        });
        payload = &payload[12 + size..];
    }
    writes
}
