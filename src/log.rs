//! Group commit: entries queue in memory, and one waiting thread writes all of them
//! with a single fsync while the others sleep.

use std::io;
use std::mem;

use parking_lot::{Condvar, Mutex, MutexGuard};

use crate::tx::Write;
use crate::wal::{OldLog, Wal};

/// Log size at which the page thread starts writing it to the database file.
const FULL: u64 = 4 << 20;
/// Log size at which writers wait for the page thread to catch up.
const LIMIT: u64 = 4 * FULL;

struct State {
    pending: Vec<u8>,
    /// Sequence number of the last entry queued, and of the last one on disk.
    queued: u64,
    durable: u64,
    flushing: bool,
    /// Bytes in the log file and the queue.
    size: u64,
    /// Set after an I/O error, when memory and disk may disagree.
    failed: bool,
    /// Tells the background threads to finish.
    closed: bool,
}

pub struct Log {
    state: Mutex<State>,
    /// Signals progress: entries became durable, or the log shrank.
    flushed: Condvar,
    /// Wakes the log thread.
    work: Condvar,
    /// Wakes the page thread.
    full: Condvar,
    wal: Mutex<Wal>,
}

impl Log {
    pub fn new(wal: Wal) -> Self {
        let state = State {
            pending: Vec::new(),
            queued: 0,
            durable: 0,
            flushing: false,
            size: wal.len(),
            failed: false,
            closed: false,
        };
        Log {
            state: Mutex::new(state),
            flushed: Condvar::new(),
            work: Condvar::new(),
            full: Condvar::new(),
            wal: Mutex::new(wal),
        }
    }

    /// Queues an entry and returns its sequence number.
    pub fn append(&self, entry: &[u8]) -> u64 {
        let mut state = self.state.lock();
        state.pending.extend_from_slice(entry);
        state.size += entry.len() as u64;
        state.queued += 1;
        self.work.notify_one();
        if state.size >= FULL {
            self.full.notify_one();
        }
        state.queued
    }

    /// The log thread's loop, for asynchronous writes: flushes whatever is queued until
    /// the log is closed and drained, or a write fails.
    pub fn flush_until_closed(&self) {
        loop {
            let last = {
                let mut state = self.state.lock();
                while state.durable == state.queued && !state.closed {
                    self.work.wait(&mut state);
                }
                if state.durable == state.queued {
                    return;
                }
                state.queued
            };
            // A failure is remembered, and reported by later calls.
            if self.wait(last).is_err() {
                return;
            }
        }
    }

    pub fn close(&self) {
        self.state.lock().closed = true;
        self.work.notify_one();
        self.full.notify_one();
    }

    /// Refuses all further changes.
    pub fn fail(&self) {
        self.state.lock().failed = true;
        self.flushed.notify_all();
    }

    pub fn latest(&self) -> u64 {
        self.state.lock().queued
    }

    /// Sleeps until the log is full, or returns false once it is closed or has failed.
    pub fn wait_until_full(&self) -> bool {
        let mut state = self.state.lock();
        while state.size < FULL && !state.closed {
            self.full.wait(&mut state);
        }
        !state.closed && !state.failed
    }

    /// Holds writers back while the log is far too long. Call without holding locks.
    pub fn wait_for_room(&self) {
        let mut state = self.state.lock();
        while state.size >= LIMIT && !state.failed {
            self.flushed.wait(&mut state);
        }
    }

    pub fn check(&self) -> io::Result<()> {
        if self.state.lock().failed {
            return Err(failure());
        }
        Ok(())
    }

    /// Returns once entry `seq` is on disk.
    pub fn wait(&self, seq: u64) -> io::Result<()> {
        let mut state = self.state.lock();
        while state.durable < seq {
            if state.failed {
                return Err(failure());
            }
            if state.flushing {
                self.flushed.wait(&mut state);
                continue;
            }
            // Lead: write everything queued so far, letting others queue meanwhile.
            state.flushing = true;
            let batch = mem::take(&mut state.pending);
            let last = state.queued;
            let result = MutexGuard::unlocked(&mut state, || self.wal.lock().append(&batch));
            state.flushing = false;
            match result {
                Ok(()) => state.durable = last,
                Err(_) => state.failed = true,
            }
            self.flushed.notify_all();
            result?;
        }
        Ok(())
    }

    /// Flushes the queue and starts a new log, returning the old one unless it is empty.
    pub fn rotate(&self) -> io::Result<Option<OldLog>> {
        self.wait(self.latest())?;
        let mut wal = self.wal.lock();
        self.check()?;
        let len = wal.len();
        if len == 0 {
            return Ok(None);
        }
        let old = wal.rotate()?;
        self.state.lock().size -= len;
        self.flushed.notify_all();
        Ok(Some(old))
    }

    /// Flushes the queue, lets `apply` store every entry, then empties the log.
    /// Nothing may be appended while this runs.
    pub fn checkpoint(
        &self,
        apply: impl FnOnce(Vec<Vec<Write>>) -> io::Result<()>,
    ) -> io::Result<()> {
        self.check()?;
        self.wait(self.latest())?;
        let mut wal = self.wal.lock();
        let result = wal.entries().and_then(apply).and_then(|()| wal.clear());
        let mut state = self.state.lock();
        match result {
            Ok(()) => state.size = 0,
            Err(_) => state.failed = true,
        }
        self.flushed.notify_all();
        result
    }
}

fn failure() -> io::Error {
    io::Error::other("an earlier write failed; reopen the database")
}
