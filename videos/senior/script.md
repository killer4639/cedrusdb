# CedrusDB for engineers: building a persistent key-value store

10:00 long · 1483 words · about 158 words a minute

Each paragraph has its own start time. Leave a short breath between paragraphs.

## 1. Intro (0:00 to 0:30)

*On screen: title, then the four parts of the talk*

**0:00** This is CedrusDB, a key-value store. It keeps its whole index on disk, it’s still fast, and it recovers from a crash in under a second.

**0:10** It comes from a paper out of Cornell. I rebuilt it from scratch, in about two thousand lines of Rust. The original is about eight thousand, so I’ll tell you what I left out.

**0:24** We’ll go from the index, to the file, to the log, to the locks.

## 2. Why another store? (0:30 to 1:08)

*On screen: three existing designs and what each one costs*

**0:30** Why does this need to exist? There are three usual designs. B-plus-trees, like LMDB, give great reads, but a tiny update rewrites whole pages.

**0:40** LSM trees, like RocksDB, turn writes into sequential appends. They pay later, with compaction, and with reads that check several places.

**0:48** And in-memory indexes with a log, like FASTER or Masstree. Very fast, but after a crash, the index has to be brought back. For a hundred million items, that took about thirty seconds.

**1:01** CedrusDB’s bet: keep the index on disk, always ready to use, and make it fast anyway.

## 3. The lazy-trie (1:08 to 2:02)

*On screen: alice’s real hash walks down the tree; then the sluggishness numbers*

**1:08** The index is a trie over hashed keys. Hash the key to 256 bits. Each byte picks one of 256 slots, one byte per level. So the hash is the path.

**1:21** Hashing keeps the tree balanced, with no rebalancing. Its height is about log base 256 of n. And every node has the same size, which pays off later. The price is order: no range queries.

**1:34** But a node is two kilobytes, and near the bottom most would be almost empty. So the trie is lazy. A slot can point to a child, or straight to a small list of items.

**1:48** Only when a list passes a limit, called sluggishness, does it become a node. In the paper, raising that limit from four to sixteen shrank the tree from over 23 gigabytes to 144 megabytes.

## 4. Split and collapse (2:02 to 2:40)

*On screen: heidi, ruby and brian (real hashes) split into a new node; a delete folds it back*

**2:02** Here’s a split, with the limit set to two. Heidi and Ruby both land in slot 198, so they share a list. Then Brian arrives. That’s three.

**2:13** So we allocate a node, relink each record by its second byte, and swing the parent’s slot to the new node. No record is copied.

**2:23** One detail: we count distinct hashes, not items. Two keys with the same full hash can never be separated, so counting items would split forever.

**2:33** Delete does the reverse. A node left with just one list, or nothing, folds back into its parent.

## 5. The file is the tree (2:40 to 3:23)

*On screen: the file layout byte by byte, and the tag in the lowest bit of a slot*

**2:41** Now let’s put it on disk. The tree is the file. A pointer is just a byte offset. Nothing to serialise, and nothing to rebuild on startup.

**2:51** A node is 256 slots of eight bytes, a 32-byte bitmask, and an eight-byte lock. Remember that lock.

**2:59** A record holds the offset of the next one, the full hash, two lengths, then key and value. Keeping the hash means a split never hashes a key again.

**3:10** Every offset is a multiple of eight, so its lowest bit is always zero. We borrow it: one means list, zero means child. One read tells us where to go, and what’s there.

## 6. Who writes the file? (3:23 to 4:08)

*On screen: a shared mapping leaks a half-done change; a private copy does not*

**3:24** We map the file into memory, so a lookup is just a memory read. But who writes changes back?

**3:31** With a normal shared mapping, the kernel does, whenever it likes. It could write a page before our log entry is safe. Crash there, and the file holds half a change that nothing can undo.

**3:45** The paper also found it slow, with the same pages written over and over.

**3:51** So we map it copy-on-write. The first change to a page gives us a private copy, and the file underneath stays as it was.

**4:00** Now the file changes only through our own code, and only with data that’s already in the log.

## 7. The write-ahead log (4:08 to 5:00)

*On screen: one entry per transaction, replay, a torn tail, then group commit*

**4:08** Every operation is a transaction. We collect its writes on the side, and turn them into one log entry: offset, size, bytes, and a checksum over all of it.

**4:20** Each write says: put these bytes there. Replaying twice gives the same result, so recovery can crash halfway, and simply start again.

**4:29** If the last entry is torn, its checksum fails, and we stop there. So a transaction happens fully, or not at all.

**4:37** The slow part is the fsync, so writers share it. While one fsync runs, new entries pile up, and the next one carries them all. That’s group commit.

**4:48** Or you can return before the fsync. After a crash you may lose the last few writes, but never one from the middle, and never half a batch.

## 8. Emptying the log (5:00 to 5:52)

*On screen: log rotation, merging into blocks, and the crash cases*

**5:00** The log can’t grow forever, so a background thread moves changes into the file. At four megabytes, we rename the log to old, and start a fresh one. Writers carry on.

**5:13** The thread merges the old log into four-kilobyte blocks. A block changed a thousand times is written just once. Then it fsyncs the file, empties the old log, and deletes it.

**5:25** Crash before that, and the old log is still there. So we replay the old one, then the new one.

**5:33** Why empty it before deleting? Because a delete may not survive a crash. If a stale log came back, replaying it could undo newer changes. An empty one is harmless.

**5:44** Two limits. If writers outrun the thread, they wait at sixteen megabytes. And growing the file briefly pauses everyone.

## 9. Reusing space (5:52 to 6:25)

*On screen: a free stack for nodes; boundary tags merge neighbours for records*

**5:53** Deletes leave holes. Nodes all have one size, so free ones go on a stack: push and pop.

**6:00** Records vary, so every block has its size at both ends. When we free one, we look just before it and just after it, and merge with any free neighbour.

**6:12** To allocate, we scan the list of holes from where we last stopped. And all of this goes through the same log, so a crash can’t leak space, or hand it out twice.

## 10. Locking (6:25 to 7:14)

*On screen: the three ways of walking down: get, insert, delete*

**6:26** Now, concurrency. Each node has a reader-writer lock, covering its slots and the lists below them.

**6:32** A get goes hand over hand. Lock the child, then let go of the parent. It never holds more than two.

**6:41** An insert only changes the last node it reaches. So it walks down like a reader, and takes a write lock at the bottom. Readers higher up aren’t blocked.

**6:52** A delete may collapse nodes on the way back up, so it write-locks the whole path. And a batch locks the whole tree, so nobody sees half of one.

**7:03** Everyone locks from the root down, so there are no deadlocks. Writers still take turns for one short section: the allocator and the log order.

## 11. Locks inside the nodes (7:14 to 8:17)

*On screen: a cache line bouncing between cores, then the lock moves into the node, with the real code*

**7:14** My favourite optimisation. At first, these locks sat in a hash map beside the tree. It worked, but eight readers kept slowing each other down. Why, if readers don’t block each other?

**7:27** Because taking a read lock is a write. It adds one to a counter. And only one core at a time can own a cache line it writes. A three-level lookup did twelve of those, on counters every thread shared.

**7:42** So we moved each lock into its node. Its last eight bytes are zero in the file, and an unlocked lock happens to be eight zero bytes.

**7:53** So we take the node’s address, step to those bytes, and tell Rust: this is a lock.

**8:00** Twelve updates became four. With eight threads, gets went from about five million a second to sixteen.

**8:07** It’s unsafe code, so the compiler checks the size and the zero. And locks never go into the log, so every node wakes up unlocked.

## 12. The bitmask (8:17 to 8:43)

*On screen: scanning 256 slots against four 64-bit words*

**8:18** One small one. After a delete, we ask: does this node still branch? Checking 256 slots means reading two kilobytes.

**8:26** So each node keeps one bit per slot, in four 64-bit words. Counting trailing zeros finds the next used slot, and one more trick clears that bit. Once we’ve seen two, we stop.

**8:38** Deletes got about twenty percent faster in my rough test.

## 13. Does it work? (8:43 to 9:24)

*On screen: the paper’s table as two charts, then my own rough numbers, kept apart*

**8:44** Does it work? These are the paper’s numbers, for their version: a hundred million items, half the operations updates.

**8:51** Recovery takes 0.6 seconds. FASTER needs 28, and KVell 92. LMDB is practically instant.

**8:57** On throughput, it does 391 thousand operations a second, about twice LMDB and RocksDB. Masstree is far ahead at 1.1 million, but it pays for that at recovery.

**9:08** CedrusDB isn’t the best at either. It’s good at both.

**9:12** And mine? On a laptop, with a small data set, about two million gets a second on one thread, sixteen million on eight. A different test, so don’t compare them.

## 14. Limits, and what to remember (9:24 to 10:00)

*On screen: what the design can’t do, what I skipped, and the takeaway*

**9:25** The limits. There are no range queries. And the paper says it’s weaker when you only write, or when the data is much bigger than memory.

**9:35** I also skipped parts: the paper’s own page replacement, Linux async I/O, and finer locking for batches.

**9:42** If you remember one thing: one simple structure made everything else simple.

**9:47** Fixed-size nodes made allocation easy. No rebalancing made locking easy. And offsets instead of pointers made recovery easy.

**9:54** That’s how a database fits in two thousand lines. Thanks for watching.
