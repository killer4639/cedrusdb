# I built a database from scratch. Here is how it works.

5:00 long · 713 words · about 155 words a minute

Each paragraph has its own start time. Leave a short breath between paragraphs.

## 1. Start (0:00 to 0:20)

*On screen: a chat reappears after the phone restarts, then the title*

**0:00** Every time you open an app and your messages are still there, a database did that.

**0:07** I wanted to know how one works, so I built one, from a research paper called CedrusDB.

**0:14** In the next five minutes, I’ll show you how it works. No background needed.

## 2. What it does (0:20 to 0:46)

*On screen: put, get and delete, using Alice and her phone number*

**0:20** My database does three things.

**0:23** You can put something in: the name Alice, and her phone number.

**0:28** You can get it back: give it Alice, and it gives you the number.

**0:33** And you can delete it.

**0:36** The name is called the key. What we keep with it is the value. The hard part is doing it fast, and never losing anything.

## 3. Two places to keep data (0:46 to 1:14)

*On screen: a desk (memory) and a filing cabinet (disk); the power goes and the desk is cleared*

**0:47** Your computer has two places to keep data.

**0:50** Memory is like your desk. Everything is within reach, so it’s fast. But when the power goes, the desk is wiped clean.

**0:59** The disk is like a filing cabinet in the next room. It’s safe for years, but every trip is slow.

**1:07** A good database wants both: the speed of the desk, and the safety of the cabinet.

## 4. Finding things (1:14 to 1:40)

*On screen: searching a long list, then names turning into numbers (these are the real hashes)*

**1:15** First problem: finding things. Imagine ten million names in one long list. To find Alice, you may have to check every one.

**1:24** So we turn each name into numbers, with a hash function. It’s a bit of maths whose results look random.

**1:32** Alice always becomes 137, 48, 223, and so on. Bob becomes 88, 28, 182. Same name, same numbers, every time.

## 5. Follow the numbers (1:40 to 2:16)

*On screen: a room of 256 doors; Bob and Mia share door 88 until a second room separates them*

**1:41** Now picture a room with 256 numbered doors.

**1:44** Alice’s first number is 137. So we walk to door 137 and leave her data there. To find it later, we go straight to that door. No searching.

**1:55** But Bob and Mia both get door 88.

**1:59** That’s why we have more numbers. Behind door 88, we build another room. Bob’s second number is 28, and Mia’s is 56. So now they’re apart.

**2:09** And every room multiplies the doors by 256. Three rooms deep, that’s more than sixteen million.

## 6. Be lazy (2:16 to 2:51)

*On screen: nearly empty rooms, then names sharing a door until the list is too long*

**2:17** There’s one catch: rooms take space. Build one every time two names share a door, and most will be nearly empty.

**2:25** So the paper has a lovely trick: be lazy. Let a few names share a door, as a short list.

**2:34** Only when that list gets too long do we build the room, and spread them out.

**2:40** In the paper’s test, with a hundred million items, letting lists grow from four names to sixteen shrank the rooms from 23 gigabytes to 144 megabytes.

## 7. Not losing things (2:51 to 3:36)

*On screen: the power fails halfway; a diary lets us finish the job*

**2:51** Next problem. The power goes out, halfway through a change.

**2:56** The file is now half old and half new. That’s a broken database.

**3:01** The fix is to keep a diary. Before we touch the main file, we write down what we’re about to do, and make sure it’s safely on disk.

**3:12** If the power fails, we open the diary and do those steps again. Doing one twice is fine: each just says, set this to that.

**3:22** And if the last line is half written? Each entry has a seal, called a checksum. If the seal is broken, we ignore it. So every change happens completely, or not at all.

## 8. A helper in the background (3:36 to 3:57)

*On screen: you write in the diary, a helper copies pages to the main file*

**3:36** Writing in the diary is quick, because we only add to the end. Updating the main file is slower, because we jump around.

**3:46** So a helper in the background does that. You keep going. The helper copies finished changes into the main file, then throws the old diary away.

## 9. Many people at once (3:57 to 4:30)

*On screen: one key and a queue, then one lock per room*

**3:57** Last problem: lots of people at once. One key for the whole building is safe, but everyone waits in a queue.

**4:06** Instead, each room gets its own lock. People who are only reading can be in a room together. Only someone making a change needs it alone.

**4:16** So people in different rooms rarely get in each other’s way.

**4:21** In a rough test on my laptop, one reader does about two million lookups a second. Eight readers together do about sixteen million.

## 10. The whole thing (4:30 to 5:00)

*On screen: the six ideas, one by one*

**4:31** So that’s a whole database. Turn a name into numbers. Follow the numbers through the doors. Be lazy about building rooms.

**4:39** Write it in the diary first. Let a helper tidy up. And give every room its own lock.

**4:47** It’s about two thousand lines of code, and none of it is magic.

**4:52** For the file layout, the crash cases and the locks, watch the longer video. Thanks for watching.
