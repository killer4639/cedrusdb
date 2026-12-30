import { C, W, clamp, ease, mix, lerp, slotX } from './engine.mjs';

const CX = W / 2;

/** A list item. */
const item = (g, name, x, y, { c = C.gold, a = 1, w = 170 } = {}) =>
  g.tag(name, x, y, { s: 32, f: c, c: C.bg, minW: w, h: 66, a });

/** One horizontal bar per row, growing with `q`. */
function bars(g, rows, x, y, { max, width, step = 100, h = 62, label = 230 }) {
  rows.forEach(({ n, v, s, c = C.dim, q }, i) => {
    const cy = y + i * step;
    g.a(clamp(q * 3), () => {
      g.text(n, x, cy, { s: 34, w: 600, c: c === C.dim ? C.muted : c });
      const w = Math.max(4, v / max * width * q);
      g.box(x + label, cy - h / 2, w, h, { f: c, r: 6 });
      g.text(s, x + label + w + 18, cy, { s: 32, w: 700, c: c === C.dim ? C.text : c });
    });
  });
}

export default {
  title: 'CedrusDB for engineers: building a persistent key-value store',
  seconds: 600,
  scenes: [
    {
      id: 'intro', title: 'Intro', bare: true,
      screen: 'title, then the four parts of the talk',
      beats: [
        'This is CedrusDB, a key-value store. It keeps its whole index on disk, it’s still fast, and it recovers from a crash in under a second.',
        'It comes from a paper out of Cornell. I rebuilt it from scratch, in about two thousand lines of Rust. The original is about eight thousand, so I’ll tell you what I left out.',
        'We’ll go from the index, to the file, to the log, to the locks.',
      ],
      draw({ g, t, b, at, p }) {
        const up = p(b(2), 0.8) * -110;
        g.rise(p(0.2, 0.8), () => g.mid('CedrusDB', CX, 420 + up, { s: 150, w: 700 }));
        [['index on disk', 'keeps its whole', C.blue], ['still fast', 'still fast', C.gold], ['recovers in under 1 s', 'recovers', C.green]].forEach(([s, ph, c], i) =>
          g.rise(p(at(0, ph)), () => g.tag(s, CX + (i - 1) * 470, 580 + up, { s: 34, c, minW: 420, h: 84 })));
        g.a(p(b(1)), () => {
          g.mid('Yin, Zhang, van Renesse, Sirer · Cornell University', CX, 700 + up, { s: 32, c: C.muted });
          g.a(p(at(1, 'I rebuilt it')), () => g.mid('mine: ~2,000 lines of Rust      paper: ~8,000', CX, 760 + up, { s: 32, c: C.rose, w: 600 }));
        });
        ['index', 'file', 'log', 'locks'].forEach((s, i) => {
          const q = p(at(2, `the ${s}`)), x = CX + (i - 1.5) * 340;
          g.rise(q, () => g.tag(s, x, 810, { s: 44, f: C.rose, c: C.bg, minW: 240, h: 100 }));
          if (i) g.arrow([[x - 212, 810], [x - 130, 810]], { q });
        });
      },
    },
    {
      id: 'gap', title: 'Why another store?',
      screen: 'three existing designs and what each one costs',
      beats: [
        'Why does this need to exist? There are three usual designs. B-plus-trees, like LMDB, give great reads, but a tiny update rewrites whole pages.',
        'LSM trees, like RocksDB, turn writes into sequential appends. They pay later, with compaction, and with reads that check several places.',
        'And in-memory indexes with a log, like FASTER or Masstree. Very fast, but after a crash, the index has to be brought back. For a hundred million items, that took about thirty seconds.',
        'CedrusDB’s bet: keep the index on disk, always ready to use, and make it fast anyway.',
      ],
      draw({ g, t, b, at, p }) {
        const cols = [
          ['B+-tree', 'LMDB', C.blue, 'great reads', 'rewrites whole pages', 0, 'B-plus-trees', 'great reads', 'but a tiny'],
          ['LSM tree', 'RocksDB', C.gold, 'sequential writes', 'compaction, more reads', 1, 'LSM trees', 'turn writes', 'They pay later'],
          ['in-memory + log', 'FASTER, Masstree', C.rose, 'very fast', '~30 s to recover', 2, 'in-memory', 'Very fast', 'For a hundred'],
        ];
        cols.forEach(([n, ex, c, good, bad, i, k1, k2, k3], j) => {
          const x = 120 + j * 575;
          g.a(1 - p(b(3)) * 0.65, () => g.rise(p(at(i, k1)), () => {
            g.box(x, 190, 530, 560, { f: C.panel, st: c, lw: 3, r: 20 });
            g.text(n, x + 40, 250, { s: 48, w: 700, c });
            g.text(ex, x + 40, 306, { s: 30, c: C.muted });
            const cx = x + 265;
            if (j === 0) {
              const hot = p(at(0, 'but a tiny'), 0.6);
              const nodes = [[cx, 385], [cx - 130, 480], [cx, 480], [cx + 130, 480]];
              nodes.slice(1).forEach(q => g.line(cx, 405, q[0], q[1] - 20, { c: C.line }));
              nodes.forEach(([a, y], k) => {
                g.box(a - 52, y - 22, 104, 44, { f: C.panel2, r: 6 });
                if (k === 0 || k === 3) g.box(a - 52, y - 22, 104, 44, { f: C.red, r: 6, a: hot });
              });
            } else if (j === 1) {
              const merge = p(at(1, 'with compaction'), 0.9);
              for (let k = 0; k < 5; k++) g.a(p(at(1, 'turn writes') + k * 0.2) * (k < 3 ? 1 - merge : 1), () =>
                g.box(cx - 200 + k * 82, 375, 72, 40, { f: c, r: 6 }), k < 3 ? (82 - k * 82) * merge : 0, k < 3 ? 80 * merge : 0);
              g.box(cx - 200, 455, 400, 44, { f: C.panel2, r: 6 });
              g.box(cx - 200, 455, 400, 44, { f: C.gold, r: 6, a: merge * 0.7 });
            } else {
              const lost = p(at(2, 'but after a crash'), 0.5), load = clamp((t - at(2, 'has to be brought')) / 4);
              for (let k = 0; k < 24; k++) {
                const a = k / 24 < load ? 1 : 1 - lost;
                g.box(cx - 200 + (k % 8) * 51, 365 + Math.floor(k / 8) * 48, 42, 38, { f: C.panel2, r: 5 });
                g.box(cx - 200 + (k % 8) * 51, 365 + Math.floor(k / 8) * 48, 42, 38, { f: c, r: 5, a });
              }
            }
            g.a(p(at(i, k2)), () => { g.tick(x + 58, 595, 15); g.text(good, x + 92, 595, { s: 34, c: C.green }); });
            g.a(p(at(i, k3)), () => { g.cross(x + 58, 675, 13); g.text(bad, x + 92, 675, { s: 34, c: C.red }); });
          }));
        });
        g.rise(p(b(3) + 0.3), () => {
          g.box(CX - 660, 810, 1320, 150, { f: C.panel, st: C.green, lw: 4, r: 20 });
          g.mid('CedrusDB: the index lives on disk, always ready to use', CX, 885, { s: 44, w: 700, c: C.green });
        });
      },
    },
    {
      id: 'trie', title: 'The lazy-trie',
      screen: 'alice’s real hash walks down the tree; then the sluggishness numbers',
      beats: [
        'The index is a trie over hashed keys. Hash the key to 256 bits. Each byte picks one of 256 slots, one byte per level. So the hash is the path.',
        'Hashing keeps the tree balanced, with no rebalancing. Its height is about log base 256 of n. And every node has the same size, which pays off later. The price is order: no range queries.',
        'But a node is two kilobytes, and near the bottom most would be almost empty. So the trie is lazy. A slot can point to a child, or straight to a small list of items.',
        'Only when a list passes a limit, called sluggishness, does it become a node. In the paper, raising that limit from four to sixteen shrank the tree from over 23 gigabytes to 144 megabytes.',
      ],
      draw({ g, t, b, at, p, io }) {
        g.a(1 - p(b(3) + 0.3, 0.5), () => {
          const hash = ['89', '30', 'df', '9b', 'e5', 'de'], step = i => at(0, 'Each byte') + i * 1.15;
          g.a(p(at(0, 'Hash the key')), () => {
            g.tag('alice', 230, 220, { s: 42, f: C.rose, c: C.bg, minW: 200, h: 84, mono: true });
            g.arrow([[345, 220], [450, 220]], { c: C.rose });
            hash.forEach((h, i) => {
              const on = i < 2 ? p(step(i), 0.4) : 0;
              g.box(480 + i * 110, 180, 98, 80, { f: C.panel2, r: 10 });
              g.box(480 + i * 110, 180, 98, 80, { f: C.rose, r: 10, a: on });
              g.mid(h, 529 + i * 110, 220, { s: 38, mono: true, w: 600, c: on > 0.5 ? C.bg : C.text });
            });
            g.text('… 32 bytes', 1160, 220, { s: 32, c: C.muted });
          });
          const w = 1150, x = 120;
          const s0 = slotX(x, w, 137), s1 = slotX(x + 230, w, 48);
          g.node(x, 400, w, { label: 'root', a: p(0.6), marks: [{ i: 137, a: p(step(0)) }] });
          g.arrow([[s0, 465], [s0, 530], [s0 - 100, 530], [s0 - 100, 594]], { c: C.rose, q: p(step(0) + 0.5) });
          g.node(x + 230, 605, w, { a: p(step(0) + 0.7), marks: [{ i: 48, a: p(step(1)) }, { i: 201, c: C.gold, a: p(at(2, 'or straight')) }] });
          g.arrow([[s1, 670], [s1, 760]], { c: C.rose, q: p(step(1) + 0.5) });
          item(g, 'alice', s1, 800, { c: C.gold, a: p(step(1) + 0.9) });
          const sl = slotX(x + 230, w, 201);
          const lq = p(at(2, 'to a small list'));
          g.arrow([[sl, 670], [sl, 760]], { c: C.gold, q: p(at(2, 'or straight')) });
          ['k1', 'k2', 'k3'].forEach((n, i) => {
            if (i) g.line(sl + i * 150 - 90, 800, sl + i * 150 - 60, 800, { c: C.gold, a: lq });
            item(g, n, sl + i * 150, 800, { a: p(at(2, 'to a small list') + i * 0.2), w: 118 });
          });
          g.a(io(b(1), b(2)), () => {
            const L = [['balanced by the hash', 'Hashing keeps', C.green], ['height ≈ log₂₅₆ n', 'Its height', C.green], ['nodes all one size', 'every node', C.green], ['no range queries', 'no range', C.red]];
            L.forEach(([s, ph, c], i) => g.rise(p(at(1, ph)), () => {
              const x = 1130 + (i % 2) * 420, y = 790 + Math.floor(i / 2) * 90;
              g.box(x - 200, y - 36, 400, 72, { f: C.panel, st: c });
              g.mid(s, x, y, { s: 31, c });
            }));
          });
          g.note('100 million items: about 4 levels at most', io(at(1, 'about log'), b(2)), C.green);
          g.note('a slot holds: nothing, a child node, or a list', p(at(2, 'A slot can')));
        });
        g.a(p(b(3) + 0.6), () => {
          g.mid('size of the tree, 100 million items (paper)', CX, 220, { s: 36, c: C.muted });
          const q = p(at(3, 'from over'), 0.9), r = p(at(3, 'to 144'), 0.8);
          g.text('sluggishness 4', 180, 360, { s: 36, w: 600 });
          g.box(180, 400, 1560 * q, 130, { f: C.red });
          g.text('more than 23 GB', 220, 465, { s: 54, w: 700, c: C.bg, a: q });
          g.text('sluggishness 16', 180, 630, { s: 36, w: 600 });
          g.box(180, 670, 10 * r, 130, { f: C.green, r: 3 });
          g.text('144 MB', 225, 735, { s: 76, w: 700, c: C.green, a: r });
          g.note('sluggishness = the longest list a slot may hold', p(at(3, 'called sluggishness')));
        });
      },
    },
    {
      id: 'split', title: 'Split and collapse',
      screen: 'heidi, ruby and brian (real hashes) split into a new node; a delete folds it back',
      beats: [
        'Here’s a split, with the limit set to two. Heidi and Ruby both land in slot 198, so they share a list. Then Brian arrives. That’s three.',
        'So we allocate a node, relink each record by its second byte, and swing the parent’s slot to the new node. No record is copied.',
        'One detail: we count distinct hashes, not items. Two keys with the same full hash can never be separated, so counting items would split forever.',
        'Delete does the reverse. A node left with just one list, or nothing, folds back into its parent.',
      ],
      draw({ g, t, b, at, p, io }) {
        const w = 1500, x = 210, y = 260, sx = slotX(x, w, 198), cy = 520;
        const split = p(at(1, 'we allocate'), 0.7), fold = p(at(3, 'folds back'), 0.9), up = split * (1 - fold);
        g.node(x, y, w, { h: 64, label: 'parent, first byte', marks: [{ i: 198, c: up > 0.5 ? C.blue : C.gold, w: 76 }] });
        g.a(up, () => g.node(x, cy, w, { h: 64, label: 'new node, second byte' }));
        const recs = [['heidi', 71, 0, 'Heidi'], ['ruby', 111, 0, 'Ruby'], ['brian', 179, 0, 'Then Brian']];
        const gone = [0, p(at(3, 'A node left') - 0.4, 0.5), p(at(3, 'A node left') - 0.1, 0.5)];
        g.arrow([[sx, y + 72], [sx, 452]], { c: C.gold, q: p(at(0, 'both land')), a: 1 - split });
        g.arrow([[sx, y + 72], [sx, cy - 10]], { c: C.blue, q: p(at(1, 'swing the parent')), a: up });
        g.arrow([[sx, y + 72], [sx, 452]], { c: C.gold, a: fold });
        recs.forEach(([n, i, _, ph], k) => {
          const listAt = [sx - 330 + k * 200, 500];
          const nodeAt = [slotX(x, w, i), 760];
          const mv = p(at(1, 'relink each') + k * 0.35, 0.8);
          let [px, py] = lerp(listAt, nodeAt, mv);
          if (k === 0) [px, py] = lerp([px, py], [sx, 500], fold);
          const a = p(at(0, ph)) * (1 - gone[k]);
          g.a(mv * (1 - (k === 0 ? fold : gone[k])), () => {
            g.box(slotX(x, w, i) - 34, cy - 4, 68, 72, { f: C.gold, r: 8 });
            g.mid(String(i), slotX(x, w, i), cy + 32, { s: 27, w: 700, c: C.bg });
            g.arrow([[slotX(x, w, i), cy + 74], [slotX(x, w, i), 720]], { c: C.gold });
          });
          if (k) g.line(listAt[0] - 116, 500, listAt[0] - 84, 500, { c: C.gold, a: a * (1 - mv) });
          item(g, n, px, py, { a });
          g.mid(`198 · ${i}`, px, py + 54, { s: 24, c: C.muted, mono: true, a });
        });
        g.note('3 is more than the limit of 2', io(at(0, 'That’s three'), b(1)), C.red);
        g.note('relinked, never copied', io(at(1, 'No record'), b(2)), C.green);
        g.note('same full hash = never separable, so count hashes, not items', io(at(2, 'Two keys'), b(3)));
        g.note('one list left: the node folds away', p(at(3, 'folds back')), C.green);
      },
    },
    {
      id: 'file', title: 'The file is the tree',
      screen: 'the file layout byte by byte, and the tag in the lowest bit of a slot',
      beats: [
        'Now let’s put it on disk. The tree is the file. A pointer is just a byte offset. Nothing to serialise, and nothing to rebuild on startup.',
        'A node is 256 slots of eight bytes, a 32-byte bitmask, and an eight-byte lock. Remember that lock.',
        'A record holds the offset of the next one, the full hash, two lengths, then key and value. Keeping the hash means a split never hashes a key again.',
        'Every offset is a multiple of eight, so its lowest bit is always zero. We borrow it: one means list, zero means child. One read tells us where to go, and what’s there.',
      ],
      draw({ g, t, b, at, p, io }) {
        const blocks = [['header', 210, C.muted], ['node', 330, C.blue], ['record', 200, C.gold], ['record', 160, C.gold], ['node', 330, C.blue], ['record', 220, C.gold]];
        let x = 130;
        const xs = blocks.map(([n, w, c], i) => {
          const X = x;
          x += w + 10;
          g.rise(p(0.4 + i * 0.14), () => {
            g.box(X, 200, w, 100, { f: C.panel, st: c, lw: 3 });
            g.mid(n, X + w / 2, 250, { s: 32, w: 600, c });
          });
          return X;
        });
        g.text('trie.db', 130, 160, { s: 26, c: C.dim, mono: true });
        const ptr = p(at(0, 'A pointer'));
        g.arrow([[xs[1] + 60, 305], [xs[1] + 60, 350], [xs[4] + 20, 350], [xs[4] + 20, 306]], { c: C.rose, q: ptr });
        g.mid('offset', (xs[1] + xs[4]) / 2 + 40, 376, { s: 26, c: C.rose, a: ptr });
        g.note('open the file, and the index is there', io(at(0, 'Nothing to'), b(1)), C.green);

        const strip = (fields, y, title, c, phase) => {
          g.a(p(phase(0)), () => g.text(title, 130, y - 46, { s: 32, w: 700, c }));
          let X = 130;
          fields.forEach(([n, bytes, w, k, hot], i) => {
            g.rise(p(phase(i)), () => {
              g.box(X, y, w - 8, 96, { f: hot ? C.rose : C.panel2, st: hot ? null : c, r: 8 });
              g.mid(n, X + w / 2 - 4, y + 36, { s: 30, w: 600, c: hot ? C.bg : C.text });
              g.mid(bytes, X + w / 2 - 4, y + 72, { s: 23, c: hot ? C.bg : C.muted });
            });
            X += w;
          });
        };
        g.a(1 - p(b(3), 0.5), () => {
          const np = ['A node is', 'a 32-byte', 'an eight-byte'];
          strip([['256 slots', '2048 bytes', 1080], ['bitmask', '32', 280], ['lock', '8', 250, 0, true]], 480, 'node: 2088 bytes', C.blue, i => at(1, np[i]));
          const rp = ['the offset', 'the full hash', 'two lengths', 'two lengths', 'then key', 'and value'];
          strip([['next', '8', 170], ['hash', '32', 420], ['key len', '4', 190], ['value len', '4', 190], ['key', '…', 290], ['value', '…', 350]], 720, 'record', C.gold, i => at(2, rp[i]));
        });
        g.a(p(b(3) + 0.4), () => {
          const bits = (4104 + 2104).toString(2).padStart(16, '0');
          const tag = p(at(3, 'one means'));
          g.text('a slot holds an offset, for example 6208', 330, 470, { s: 32, c: C.muted });
          [...bits].forEach((d, i) => {
            const last = i === 15, low = i > 12;
            const X = 330 + i * 80;
            g.box(X, 520, 70, 92, { f: C.panel2, r: 8 });
            g.box(X, 520, 70, 92, { f: C.rose, r: 8, a: last ? p(at(3, 'its lowest')) : 0 });
            g.box(X, 520, 70, 92, { f: null, st: C.muted, r: 8, a: low ? p(at(3, 'a multiple')) : 0 });
            g.mid(last && tag > 0.5 ? '1' : d, X + 35, 566, { s: 44, mono: true, w: 600, c: last && t > at(3, 'its lowest') + 0.3 ? C.bg : C.text });
          });
          g.a(tag, () => g.tag('1  →  list', 660, 740, { s: 44, f: C.gold, c: C.bg, minW: 400, h: 100 }));
          g.a(p(at(3, 'zero means')), () => g.tag('0  →  child node', 1220, 740, { s: 44, f: C.blue, c: C.bg, minW: 440, h: 100 }));
          g.note('one 8-byte read: where to go, and what is there', p(at(3, 'One read')), C.green);
        });
      },
    },
    {
      id: 'mmap', title: 'Who writes the file?',
      screen: 'a shared mapping leaks a half-done change; a private copy does not',
      beats: [
        'We map the file into memory, so a lookup is just a memory read. But who writes changes back?',
        'With a normal shared mapping, the kernel does, whenever it likes. It could write a page before our log entry is safe. Crash there, and the file holds half a change that nothing can undo.',
        'The paper also found it slow, with the same pages written over and over.',
        'So we map it copy-on-write. The first change to a page gives us a private copy, and the file underneath stays as it was.',
        'Now the file changes only through our own code, and only with data that’s already in the log.',
      ],
      draw({ g, t, b, at, p, io }) {
        const cow = p(b(3), 0.6);
        const X = i => 420 + i * 220;
        g.a(p(0.4), () => {
          g.text('memory', 130, 330, { s: 36, w: 700, c: C.blue });
          g.text('file', 130, 700, { s: 36, w: 700, c: C.green });
          for (let i = 0; i < 6; i++) {
            g.box(X(i), 640, 180, 120, { f: C.panel, st: C.green });
            g.mid(`page ${i}`, X(i) + 90, 700, { s: 28, c: C.muted });
            g.box(X(i), 270, 180, 120, { f: C.panel, st: C.blue });
            g.mid(`page ${i}`, X(i) + 90, 330, { s: 28, c: C.muted });
            g.line(X(i) + 90, 396, X(i) + 90, 634, { c: C.line, dash: [8, 10], w: 3 });
          }
        });
        const dirty = p(b(1) + 0.4) * (1 - cow), leak = p(at(1, 'It could write'), 0.9) * (1 - cow);
        g.a(dirty, () => { g.box(X(2), 270, 180, 120, { f: C.gold }); g.mid('changed', X(2) + 90, 330, { s: 30, w: 700, c: C.bg }); });
        g.arrow([[X(2) + 90, 400], [X(2) + 90, 628]], { c: C.red, w: 7, q: leak, a: 1 - cow });
        g.a(leak, () => { g.box(X(2), 640, 180, 120, { f: C.red }); g.mid('half done', X(2) + 90, 700, { s: 30, w: 700, c: C.bg }); });
        g.a(leak, () => g.tag('kernel', X(2) + 215, 515, { s: 28, c: C.red }));
        g.a(p(at(1, 'Crash there'), 0.3) * (1 - cow), () => g.bolt(X(3) + 200, 515, 1.1, C.red));
        const again = io(b(2), b(3), 0.3);
        g.a(again, () => {
          for (let k = 0; k < 3; k++) {
            const f = (t * 1.3 + k / 3) % 1;
            g.box(X(4) + 70, mix(400, 600, f), 40, 28, { f: C.red, r: 5, a: Math.sin(f * Math.PI) });
          }
          g.tag('same page, again', X(4) + 90, 835, { s: 28, c: C.red });
        });
        g.a(cow, () => {
          const q = p(at(3, 'The first change'), 0.7);
          g.box(X(2), 270, 180, 120, { f: C.gold, a: q });
          g.mid('private copy', X(2) + 90, 330, { s: 26, w: 700, c: C.bg, a: q });
          g.line(X(2) + 48, 515, X(2) + 132, 515, { c: C.gold, w: 8, a: q });
          g.a(p(at(3, 'stays as')), () => g.tag('unchanged', X(2) + 90, 815, { s: 28, c: C.green }));
          g.a(p(at(4, 'only through')), () => {
            g.arrow([[1170, 860], [1170, 772]], { c: C.green, w: 6 });
            g.tag('log  →  our code', 1170, 895, { s: 32, c: C.green, st: C.green });
          });
        });
        g.text('MmapOptions::map_copy', 1240, 210, { s: 28, c: C.rose, mono: true, a: cow });
        g.note('the file never gets ahead of the log', p(at(4, 'only with data')), C.green);
      },
    },
    {
      id: 'wal', title: 'The write-ahead log',
      screen: 'one entry per transaction, replay, a torn tail, then group commit',
      beats: [
        'Every operation is a transaction. We collect its writes on the side, and turn them into one log entry: offset, size, bytes, and a checksum over all of it.',
        'Each write says: put these bytes there. Replaying twice gives the same result, so recovery can crash halfway, and simply start again.',
        'If the last entry is torn, its checksum fails, and we stop there. So a transaction happens fully, or not at all.',
        'The slow part is the fsync, so writers share it. While one fsync runs, new entries pile up, and the next one carries them all. That’s group commit.',
        'Or you can return before the fsync. After a crash you may lose the last few writes, but never one from the middle, and never half a batch.',
      ],
      draw({ g, t, b, at, p, io }) {
        g.a(1 - p(b(3), 0.5), () => {
          const f = [['length', '4', 160, 'and turn'], ['checksum', '8', 220, 'and a checksum'], ['offset', '8', 190, 'offset'], ['size', '4', 140, 'size'], ['bytes', '…', 330, 'bytes'], ['offset', '8', 190, 'bytes'], ['size', '4', 140, 'bytes'], ['bytes', '…', 270, 'bytes']];
          let x = 140;
          f.forEach(([n, s, w, ph], i) => {
            const c = i === 1 ? C.green : i < 1 ? C.muted : i < 5 ? C.gold : C.blue;
            g.rise(p(at(0, ph)), () => {
              g.box(x, 210, w - 8, 110, { f: C.panel2, st: c, r: 8 });
              g.mid(n, x + w / 2 - 4, 250, { s: 32, w: 600, c });
              g.mid(s, x + w / 2 - 4, 290, { s: 24, c: C.muted });
            });
            x += w;
          });
          g.text('one entry = one transaction', 140, 165, { s: 28, c: C.muted, a: p(at(0, 'and turn')) });
          g.a(p(b(1)), () => {
            for (let i = 0; i < 4; i++) {
              const torn = i === 3, bad = p(at(2, 'its checksum')), X = 140 + i * 250;
              const show = torn ? p(b(2)) : 1;
              g.a(show, () => {
                g.box(X, 480, torn ? 150 : 235, 110, { f: C.panel2, st: torn ? C.red : C.gold, r: 8, dash: torn ? [12, 8] : null });
                g.mid(torn ? 'torn' : `entry ${i + 1}`, X + (torn ? 75 : 117), 535, { s: 32, w: 600, c: torn ? C.red : C.gold });
                if (torn) g.cross(X + 210, 535, 22, bad);
                else g.tick(X + 117, 625, 16, p(at(2, 'its checksum') - 0.8 + i * 0.2, 0.3));
              });
            }
            g.text('log', 140, 435, { s: 28, c: C.muted });
            const runs = [at(1, 'Replaying twice'), at(1, 'and simply start')];
            g.box(1330, 440, 450, 240, { f: C.panel, st: C.green, lw: 3 });
            g.mid('file', 1555, 725, { s: 30, c: C.muted });
            [0, 1, 2].forEach(i => {
              const set = clamp((t - at(1, 'put these') - i * 0.35) * 3);
              const flash = runs.reduce((m, r) => Math.max(m, io(r + i * 0.25, r + i * 0.25 + 0.7, 0.3)), 0);
              g.box(1360 + i * 135, 480, 120, 160, { f: C.panel2, r: 8 });
              g.box(1360 + i * 135, 480, 120, 160, { f: C.gold, r: 8, a: set });
              g.box(1360 + i * 135, 480, 120, 160, { f: C.text, r: 8, a: flash * 0.7 });
            });
            g.arrow([[920, 535], [1310, 535]], { c: C.green, q: p(at(1, 'put these')) * (1 - p(b(2) - 0.3, 0.3)) });
          });
          g.note('replay once or five times: same bytes', io(at(1, 'Replaying'), b(2)), C.green);
          g.note('fully, or not at all', p(at(2, 'So a transaction')), C.green);
        });
        g.a(p(b(3) + 0.4), () => {
          const x0 = 330, len = 330, t0 = at(3, 'While one'), base = 330;
          g.text('disk', 130, base + 60, { s: 34, w: 700, c: C.green });
          [[0, 1], [1, 5], [2, 6]].forEach(([i, n]) => {
            const s = t0 - 0.6 + i * 2.6, q = clamp((t - s) / 2.4);
            const X = x0 + i * (len + 80);
            g.a(p(s, 0.3), () => {
              g.box(X, base, len, 120, { f: C.panel, st: C.green, lw: 3 });
              g.box(X, base, len * q, 120, { f: C.green, a: 0.45 });
              g.mid('fsync', X + len / 2, base + 42, { s: 34, w: 700 });
              g.mid(n === 1 ? '1 entry' : `${n} entries`, X + len / 2, base + 86, { s: 27, c: C.text });
            });
            if (i < 2) for (let k = 0; k < [5, 6][i]; k++) {
              const born = s + 0.3 + k * 0.34, go = p(s + 2.5, 0.5);
              const from = [X + 30 + k * 54, 620], to = [X + len + 80 + 60 + k * 40, base + 100];
              const [px, py] = lerp(from, to, go);
              g.a(p(born, 0.25) * (1 - go), () => {
                g.person(px, py, 0.9, C.gold);
              });
            }
          });
          g.text('writers', 130, 620, { s: 34, w: 700, c: C.gold, a: 1 - p(b(4), 0.4) });
          g.note('one fsync, many writers', io(at(3, 'That’s group'), b(4)), C.green);
          g.a(p(b(4)), () => {
            const cut = p(at(4, 'you may lose'), 0.5);
            for (let i = 0; i < 12; i++) {
              const lost = i > 8;
              g.box(330 + i * 112, 780, 100, 64, { f: C.gold, r: 8, a: lost ? 1 - cut * 0.85 : 1 });
              g.box(330 + i * 112, 780, 100, 64, { f: null, st: C.red, r: 8, a: lost ? cut : 0, dash: [8, 6] });
              g.mid(String(i + 1), 380 + i * 112, 812, { s: 28, w: 700, c: lost && cut > 0.5 ? C.red : C.bg });
            }
            g.text('async', 130, 812, { s: 34, w: 700, c: C.rose });
          });
          g.note('only the end can go missing', p(at(4, 'but never one')), C.rose);
        });
      },
    },
    {
      id: 'disk-thread', title: 'Emptying the log',
      screen: 'log rotation, merging into blocks, and the crash cases',
      beats: [
        'The log can’t grow forever, so a background thread moves changes into the file. At four megabytes, we rename the log to old, and start a fresh one. Writers carry on.',
        'The thread merges the old log into four-kilobyte blocks. A block changed a thousand times is written just once. Then it fsyncs the file, empties the old log, and deletes it.',
        'Crash before that, and the old log is still there. So we replay the old one, then the new one.',
        'Why empty it before deleting? Because a delete may not survive a crash. If a stale log came back, replaying it could undo newer changes. An empty one is harmless.',
        'Two limits. If writers outrun the thread, they wait at sixteen megabytes. And growing the file briefly pauses everyone.',
      ],
      draw({ g, t, b, at, p, io }) {
        const rot = p(at(0, 'we rename'), 0.8), empty = p(at(1, 'empties'), 0.6), del = p(at(1, 'and deletes'), 0.5);
        const back = p(b(2), 0.5) * (1 - p(b(3), 0.5));
        const log = (x, y, name, fill, c, a = 1) => g.a(a, () => {
          g.box(x, y, 380, 130, { f: C.panel, st: c, lw: 3 });
          g.box(x + 10, y + 10, 360 * fill, 110, { f: c, a: 0.5, r: 8 });
          g.text(name, x + 8, y - 26, { s: 28, mono: true, c });
        });
        const fill1 = clamp((t - 0.5) / (at(0, 'we rename') - 0.5));
        const oldA = Math.max(1 - del, back);
        g.a(1 - p(b(3), 0.4), () => {
          log(130, mix(240, 520, rot), rot > 0.5 ? '.wal.old' : '.wal', back > 0 ? 1 : fill1 * (1 - empty), rot > 0.5 ? C.gold : C.rose, oldA);
          log(130, 240, '.wal', clamp((t - at(0, 'Writers carry')) / 28), C.rose, p(at(0, 'and start')));
          g.text('4 MB', 530, 305, { s: 32, w: 700, c: C.rose, a: io(at(0, 'At four'), at(0, 'Writers carry')) });
          g.a(p(at(0, 'Writers carry')), () => {
            [0, 1, 2].forEach(i => g.person(610 + i * 75, 295, 0.95, C.rose));
            g.mid('writers', 685, 365, { s: 26, c: C.muted });
          });
          g.a(p(b(1)), () => {
            g.arrow([[530, 585], [660, 585]], { c: C.gold, q: p(at(1, 'merges')) });
            const hot = [3, 0, 3, 5, 3, 1, 3, 3];
            for (let i = 0; i < 6; i++) {
              const X = 690 + (i % 3) * 125, Y = 520 + Math.floor(i / 3) * 80;
              g.box(X, Y, 115, 68, { f: C.panel2, r: 8 });
              const n = hot.filter((h, k) => h === i && t > at(1, 'merges') + k * 0.25).length;
              g.box(X, Y, 115, 68, { f: C.gold, r: 8, a: Math.min(1, n * 0.5) });
              if (i === 3) g.mid('× 1000', X + 57, Y + 34, { s: 27, w: 700, c: C.bg, a: p(at(1, 'A block changed')) });
            }
            g.mid('4 KB blocks, in memory', 872, 720, { s: 26, c: C.muted });
            const wr = p(at(1, 'is written'), 0.8);
            g.arrow([[1080, 585], [1230, 585]], { c: C.green, q: wr });
            g.box(1260, 470, 520, 230, { f: C.panel, st: C.green, lw: 3 });
            g.mid('database file', 1520, 740, { s: 30, c: C.muted });
            [0, 1, 3, 5].forEach((i, k) => g.box(1290 + i * 78, 510, 66, 150, { f: C.green, r: 8, a: p(at(1, 'is written') + k * 0.12) }));
            g.tick(1640, 420, 18, p(at(1, 'Then it fsyncs'), 0.4));
            g.text('fsync', 1675, 420, { s: 32, w: 700, c: C.green, a: p(at(1, 'Then it fsyncs')) });
          });
          g.a(back, () => g.a(p(b(2)), () => {
            g.bolt(1160, 420, 1, C.red);
            g.tag('1st', 460, 585, { s: 30, f: C.green, c: C.bg, a: p(at(2, 'the old one')) });
            g.tag('2nd', 460, 305, { s: 30, f: C.green, c: C.bg, a: p(at(2, 'then the new')) });
          }));
        });
        g.note('crash at any point: replay old, then new', io(at(2, 'So we replay'), b(3)), C.green);
        g.a(io(b(3) + 0.4, b(4)), () => {
          g.box(250, 200, 1420, 620, { f: C.bg, st: C.line, r: 20 });
          const row = (y, title, steps, bad, t0) => {
            g.text(title, 310, y, { s: 34, w: 700, c: bad ? C.red : C.green, a: p(t0) });
            steps.forEach(([s, c], i) => {
              const q = p(t0 + 0.4 + i * 0.8);
              if (i) g.arrow([[330 + i * 430 - 60, y + 105], [330 + i * 430 - 12, y + 105]], { q });
              g.rise(q, () => {
                g.box(330 + i * 430, y + 50, 360, 110, { f: C.panel, st: c });
                g.mid(s, 510 + i * 430, y + 105, { s: 31, c });
              });
            });
          };
          row(280, 'just delete', [['crash: it’s back', C.gold], ['replay it alone', C.gold], ['newer data undone', C.red]], true, at(3, 'Because'));
          row(560, 'empty, then delete', [['crash: it’s back', C.gold], ['nothing in it', C.green], ['harmless', C.green]], false, at(3, 'An empty') - 1.4);
        });
        g.a(p(b(4)), () => {
          g.box(250, 200, 1420, 620, { f: C.bg, st: C.line, r: 20 });
          const q = p(at(4, 'If writers'), 0.5), f = clamp((t - at(4, 'If writers')) / 3);
          g.a(q, () => {
            g.text('log', 340, 300, { s: 34, w: 700, c: C.rose });
            g.box(340, 340, 1240, 110, { f: C.panel, st: C.rose, lw: 3 });
            g.box(350, 350, 1220 * f, 90, { f: C.rose, a: 0.6, r: 8 });
            g.line(340 + 310, 330, 340 + 310, 460, { c: C.gold, w: 5 });
            g.mid('4 MB: rotate', 650, 495, { s: 28, c: C.gold });
            g.text('16 MB: writers wait', 1580, 495, { s: 28, c: C.red, al: 'right', a: p(at(4, 'they wait')) });
          });
          g.a(p(at(4, 'And growing')), () => {
            g.text('growing the file', 340, 620, { s: 34, w: 700, c: C.green });
            const d = p(at(4, 'briefly pauses'), 0.8);
            g.box(340, 660, 620, 90, { f: C.green, a: 0.6 });
            g.box(960, 660, 620 * d, 90, { f: null, st: C.green, dash: [12, 8] });
            g.mid('× 2', 1270, 705, { s: 36, w: 700, c: C.green, a: d });
          });
        });
      },
    },
    {
      id: 'space', title: 'Reusing space',
      screen: 'a free stack for nodes; boundary tags merge neighbours for records',
      beats: [
        'Deletes leave holes. Nodes all have one size, so free ones go on a stack: push and pop.',
        'Records vary, so every block has its size at both ends. When we free one, we look just before it and just after it, and merge with any free neighbour.',
        'To allocate, we scan the list of holes from where we last stopped. And all of this goes through the same log, so a crash can’t leak space, or hand it out twice.',
      ],
      draw({ g, t, b, at, p, io }) {
        g.a(p(0.4), () => {
          g.text('nodes: a stack', 130, 220, { s: 34, w: 700, c: C.blue });
          const n = 3, push = p(at(0, 'push'), 0.6), pop = p(at(0, 'and pop'), 0.6);
          for (let i = 0; i < n; i++) {
            g.box(130 + i * 250, 260, 220, 80, { f: C.panel, st: C.blue, dash: [10, 8] });
            g.mid('free', 240 + i * 250, 300, { s: 30, c: C.blue });
          }
          const a = push * (1 - pop);
          g.a(a, () => {
            g.box(130 + n * 250, 260, 220, 80, { f: C.blue });
            g.mid('free', 240 + n * 250, 300, { s: 30, w: 700, c: C.bg });
          }, (1 - push) * 200 + pop * 200, 0);
        });
        const x = [130, 480, 800, 1130, 1480], w = [340, 310, 320, 340, 310], y = 520;
        const freed = p(at(1, 'When we free')), merge = p(at(1, 'and merge'), 0.8);
        g.a(p(b(1)), () => {
          g.text('records: size at both ends', 130, 470, { s: 34, w: 700, c: C.gold });
          const blk = (X, Wd, s, free, a = 1) => g.a(a, () => {
            g.box(X, y, Wd, 120, { f: free ? C.panel : C.panel2, st: free ? C.green : C.gold, lw: 3, dash: free ? [12, 8] : null });
            const c = free ? C.green : C.gold;
            [X + 8, X + Wd - 72].forEach(k => { g.box(k, y + 8, 64, 104, { f: c, r: 8, a: free ? 0.35 : 1 }); g.mid(String(s), k + 32, y + 60, { s: 26, w: 700, c: free ? C.green : C.bg }); });
            g.mid(free ? 'free' : 'record', X + Wd / 2, y + 60, { s: 30, w: 600, c });
          });
          blk(x[0], w[0], 88, false);
          blk(x[4], w[4], 80, false);
          blk(x[1], w[1], 72, true, 1 - merge);
          blk(x[2], w[2], 96, false, (1 - freed) * (1 - merge));
          blk(x[2], w[2], 96, true, freed * (1 - merge));
          blk(x[3], w[3], 104, true, 1 - merge);
          blk(x[1], x[3] + w[3] - x[1], 272, true, merge);
          const look = p(at(1, 'we look'), 0.6) * (1 - merge);
          g.arrow([[960, 660], [960, 700], [758, 700], [758, 652]], { c: C.rose, q: look, a: 1 - merge });
          g.arrow([[960, 660], [960, 700], [1170, 700], [1170, 652]], { c: C.rose, q: look, a: 1 - merge });
          g.mid('72 + 96 + 104 = 272', 975, 690, { s: 34, c: C.green, w: 700, a: merge });
        });
        g.a(p(b(2)), () => {
          const k = Math.floor(clamp((t - at(2, 'we scan')) / 2.2) * 3);
          g.text('holes', 130, 830, { s: 34, w: 700, c: C.green });
          [64, 72, 96, 80, 272, 104, 88, 112].forEach((s, i) => {
            const on = i === 1 + k;
            g.box(290 + i * 180, 785, 160, 90, { f: on ? (k === 3 ? C.green : C.rose) : C.panel2, r: 10 });
            g.mid(String(s), 370 + i * 180, 830, { s: 34, w: 600, c: on ? C.bg : C.text });
          });
        });
        g.note('need 200 bytes: start where the last search stopped', io(at(2, 'we scan'), at(2, 'And all of')));
        g.note('allocator changes are logged too', p(at(2, 'And all of')), C.green);
      },
    },
    {
      id: 'locks', title: 'Locking',
      screen: 'the three ways of walking down: get, insert, delete',
      beats: [
        'Now, concurrency. Each node has a reader-writer lock, covering its slots and the lists below them.',
        'A get goes hand over hand. Lock the child, then let go of the parent. It never holds more than two.',
        'An insert only changes the last node it reaches. So it walks down like a reader, and takes a write lock at the bottom. Readers higher up aren’t blocked.',
        'A delete may collapse nodes on the way back up, so it write-locks the whole path. And a batch locks the whole tree, so nobody sees half of one.',
        'Everyone locks from the root down, so there are no deadlocks. Writers still take turns for one short section: the allocator and the log order.',
      ],
      draw({ g, t, b, at, p, io }) {
        const nodes = [[CX, 250], [600, 450], [1320, 450], [420, 650], [780, 650], [1140, 650], [1500, 650]];
        const edges = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]];
        const state = nodes.map(() => null);
        const put = (n, s, a, c) => { if (a > 0.01) state[n] = { s, a, c }; };
        const hand = [0, 2, 5];
        const t1 = at(1, 'A get'), dt = (at(1, 'It never') - t1) / 3;
        if (t < b(2)) hand.forEach((n, i) => {
          const last = i === 2;
          put(n, 'read', io(t1 + i * dt, last ? b(2) : t1 + (i + 1) * dt + 0.7, 0.3), C.blue);
        });
        else if (t < b(3)) {
          const t2 = at(2, 'So it walks');
          [0, 1].forEach((n, i) => put(n, 'read', io(t2 + i * 0.8, t2 + i * 0.8 + 1.3, 0.3), C.blue));
          put(4, 'write', io(t2 + 1.7, b(3), 0.3), C.rose);
        } else if (t < b(4)) {
          const all = at(3, 'And a batch');
          if (t < all) [0, 2, 6].forEach((n, i) => put(n, 'write', io(at(3, 'so it write-locks') + i * 0.35, all, 0.3), C.rose));
          else nodes.forEach((_, n) => put(n, 'write', p(all + n * 0.06, 0.3), C.rose));
        } else hand.forEach((n, i) => put(n, String(i + 1), p(at(4, 'from the root') + i * 0.35, 0.3), C.green));
        edges.forEach(([a, z], i) => g.line(nodes[a][0], nodes[a][1] + 50, nodes[z][0], nodes[z][1] - 50, { c: C.line, w: 4, a: p(0.4 + i * 0.08) }));
        nodes.forEach(([x, y], i) => {
          const s = state[i];
          g.a(p(0.3 + i * 0.08), () => {
            g.box(x - 125, y - 50, 250, 100, { f: C.panel, st: C.line, lw: 3 });
            g.padlock(x - 74, y + 2, 0.95, C.dim, 1);
            g.text('node', x - 25, y, { s: 32, c: C.muted });
            if (s) g.a(s.a, () => {
              g.box(x - 125, y - 50, 250, 100, { f: s.c });
              g.padlock(x - 74, y + 2, 0.95, C.bg, 0);
              g.text(s.s, x - 25, y, { s: 34, w: 700, c: C.bg });
            });
          });
        });
        [['get', 1], ['insert', 2], ['delete, batch', 3]].forEach(([n, k]) => g.a(io(b(k), b(k + 1)), () =>
          g.text(n, 130, 250, { s: 64, w: 700, c: k === 1 ? C.blue : C.rose })));
        const cap = 850;
        g.a(io(at(1, 'Lock the child'), b(2)), () => g.mid('lock child, release parent', CX, cap, { s: 36, c: C.blue }));
        g.a(io(at(2, 'Readers higher'), b(3)), () => g.mid('only the last node is blocked', CX, cap, { s: 36, c: C.rose }));
        g.a(io(at(3, 'so it write-locks'), at(3, 'And a batch')), () => g.mid('the whole path', CX, cap, { s: 36, c: C.rose }));
        g.a(io(at(3, 'And a batch') + 0.3, b(4)), () => g.mid('the whole tree', CX, cap, { s: 36, c: C.rose }));
        g.note('always root first: no deadlocks', p(b(4)), C.green);
        g.a(p(at(4, 'Writers still')), () => g.mid('one at a time: allocator + log order', CX, cap, { s: 36, c: C.gold }));
      },
    },
    {
      id: 'node-locks', title: 'Locks inside the nodes',
      screen: 'a cache line bouncing between cores, then the lock moves into the node, with the real code',
      beats: [
        'My favourite optimisation. At first, these locks sat in a hash map beside the tree. It worked, but eight readers kept slowing each other down. Why, if readers don’t block each other?',
        'Because taking a read lock is a write. It adds one to a counter. And only one core at a time can own a cache line it writes. A three-level lookup did twelve of those, on counters every thread shared.',
        'So we moved each lock into its node. Its last eight bytes are zero in the file, and an unlocked lock happens to be eight zero bytes.',
        'So we take the node’s address, step to those bytes, and tell Rust: this is a lock.',
        'Twelve updates became four. With eight threads, gets went from about five million a second to sixteen.',
        'It’s unsafe code, so the compiler checks the size and the zero. And locks never go into the log, so every node wakes up unlocked.',
      ],
      draw({ g, t, b, at, p, io }) {
        g.a(1 - p(b(2), 0.5), () => {
          const cores = [0, 1, 2, 3, 4, 5, 6, 7];
          const bounce = t > at(1, 'It adds'), hop = (t - at(1, 'It adds')) * 1.7;
          const cx = i => 270 + i * 197;
          const own = bounce ? [0, 5, 2, 7, 3, 6, 1, 4][Math.floor(hop) % 8] : 0;
          const prev = bounce && hop > 1 ? [0, 5, 2, 7, 3, 6, 1, 4][Math.floor(hop - 1) % 8] : 0;
          cores.forEach(i => g.rise(p(0.4 + i * 0.06), () => {
            const on = bounce && own === i;
            g.box(cx(i) - 80, 230, 160, 110, { f: on ? C.rose : C.panel, st: on ? C.rose : C.blue, lw: 3 });
            g.mid(`core ${i + 1}`, cx(i), 285, { s: 32, w: 600, c: on ? C.bg : C.blue });
          }));
          g.a(p(at(1, 'It adds')), () => {
            const X = mix(cx(prev), cx(own), ease((hop % 1) * 2.5));
            g.box(X - 125, 420, 250, 100, { f: C.gold });
            g.mid(`readers: ${Math.floor(hop) % 8 + 1}`, X, 470, { s: 36, w: 700, c: C.bg });
            g.mid('one cache line, passed around', CX, 575, { s: 34, c: C.gold });
          });
          g.a(io(at(0, 'these locks'), at(1, 'It adds'), 0.4), () => {
            g.box(320, 460, 520, 230, { f: C.panel, st: C.gold, lw: 3 });
            g.mid('hash map of locks', 580, 735, { s: 30, c: C.muted });
            for (let i = 0; i < 8; i++) g.padlock(400 + (i % 4) * 120, 530 + Math.floor(i / 4) * 90, 0.9);
            g.box(1080, 460, 520, 230, { f: C.panel, st: C.blue, lw: 3 });
            g.mid('the tree', 1340, 735, { s: 30, c: C.muted });
            [[1340, 505], [1210, 610], [1340, 610], [1470, 610]].forEach(([X, Y], i) => {
              if (i) g.line(1340, 525, X, Y - 20, { c: C.line });
              g.box(X - 50, Y - 20, 100, 40, { f: C.blue, r: 6 });
            });
          });
          g.a(p(at(1, 'A three-level')), () => {
            for (let i = 0; i < 12; i++) g.a(p(at(1, 'A three-level') + i * 0.12, 0.3), () =>
              g.tag('+1', 356 + i * 110, 720, { s: 32, c: C.red, st: C.red, minW: 92, pad: 8 }));
          });
          g.note('a read lock is still a write', io(b(1), at(1, 'A three-level')), C.gold);
          g.note('12 shared counter updates for one get', p(at(1, 'A three-level')), C.red);
        });
        g.a(io(b(2), b(4)), () => {
          g.node(130, 230, 1230, { h: 80, label: 'node' });
          g.box(1370, 230, 190, 80, { f: C.panel, st: C.blue, r: 8 });
          g.mid('bitmask', 1465, 270, { s: 30, c: C.blue });
          g.box(1570, 226, 220, 88, { f: C.rose, r: 8 });
          g.padlock(1615, 268, 0.85, C.bg, 1);
          g.text('lock', 1655, 270, { s: 34, w: 700, c: C.bg });
          g.a(p(at(2, 'Its last eight')), () => {
            for (let i = 0; i < 8; i++) {
              g.box(1010 + i * 98, 390, 88, 80, { f: C.panel2, st: C.rose, r: 8 });
              g.mid('00', 1054 + i * 98, 430, { s: 36, mono: true });
            }
            g.arrow([[1680, 320], [1680, 380]], { c: C.rose });
            g.text('in the file:', 820, 430, { s: 30, c: C.muted });
          });
          g.a(p(at(2, 'and an unlocked')), () => {
            g.text('RwLock::new(())', 610, 540, { s: 32, c: C.blue, mono: true });
            g.text('= the same eight zero bytes', 1010, 540, { s: 32, c: C.green, w: 600 });
          });
          g.a(p(b(3) - 0.2), () => {
            g.code([
              'pub fn lock(&self, node: u64) -> &NodeLock {',
              '    let at = node as usize + LOCK_AT;',
              '    // bounds and alignment are checked here',
              '    unsafe { &*self.ptr.add(at).cast() }',
              '}',
            ], 330, 620, { s: 32, w: 1260, hl: { 1: io(at(3, 'step to'), at(3, 'and tell'), 0.3), 3: p(at(3, 'and tell'), 0.3) }, title: 'mapped.rs' });
          });
        });
        g.a(p(b(4) + 0.2), () => {
          g.mid('gets per second, 8 threads', CX, 200, { s: 34, c: C.muted });
          bars(g, [
            { n: 'hash map', v: 4.9, s: '~4.9 million', q: p(at(4, 'from about'), 0.8) },
            { n: 'in the node', v: 16, s: '~16 million', c: C.green, q: p(at(4, 'to sixteen'), 1) },
          ], 210, 300, { max: 16, width: 950, step: 130, h: 90, label: 260 });
          g.a(p(b(5)), () => {
            g.code([
              '// fails to compile if a new lock is not eight zero bytes',
              'const _: () = assert!(unsafe {',
              '    std::mem::transmute::<NodeLock, u64>(RwLock::new(()))',
              '} == 0);',
            ], 330, 560, { s: 32, w: 1260, title: 'mapped.rs', hl: { 1: p(at(5, 'the compiler'), 0.3), 2: p(at(5, 'the compiler'), 0.3), 3: p(at(5, 'the compiler'), 0.3) } });
            g.note('never logged, never saved: always unlocked on open', p(at(5, 'And locks')), C.green);
          });
        });
      },
    },
    {
      id: 'bitmask', title: 'The bitmask',
      screen: 'scanning 256 slots against four 64-bit words',
      beats: [
        'One small one. After a delete, we ask: does this node still branch? Checking 256 slots means reading two kilobytes.',
        'So each node keeps one bit per slot, in four 64-bit words. Counting trailing zeros finds the next used slot, and one more trick clears that bit. Once we’ve seen two, we stop.',
        'Deletes got about twenty percent faster in my rough test.',
      ],
      draw({ g, t, b, at, p, io }) {
        const used = [48, 201], scan = clamp((t - at(0, 'Checking')) / 3.2) * 256;
        for (let i = 0; i < 256; i++) {
          const x = 130 + (i % 64) * 26, y = 200 + Math.floor(i / 64) * 42, u = used.includes(i);
          g.box(x, y, 22, 36, { f: u ? C.gold : i < scan ? 'rgba(255,107,98,0.45)' : C.panel2, r: 4, a: p(0.3) });
        }
        g.text('slots: 2048 bytes to read', 130, 400, { s: 30, c: C.red, a: p(at(0, 'Checking')) });
        g.a(p(b(1)), () => {
          for (let w = 0; w < 4; w++) {
            const X = 130 + w * 420;
            g.box(X, 480, 400, 84, { f: C.panel, st: C.blue, lw: 3 });
            const hit = w === 0 ? 48 : w === 3 ? 201 - 192 : -1;
            for (let k = 0; k < 64; k++) g.box(X + 9 + k * 6, 500, 4, 44, { f: k === hit ? C.gold : C.line, r: 1 });
            const q = w === 0 ? p(at(1, 'finds the next')) : w === 3 ? p(at(1, 'Once we')) : 0;
            if (hit >= 0) g.a(q, () => {
              g.arrow([[X + 11 + hit * 6, 640], [X + 11 + hit * 6, 574]], { c: C.gold });
              g.mid(`slot ${w * 64 + hit}`, X + 11 + hit * 6 + (w ? 40 : 0), 668, { s: 32, w: 700, c: C.gold });
            });
          }
          g.text('bitmask: 32 bytes', 130, 610, { s: 30, c: C.green });
        });
        g.a(p(at(1, 'Counting')), () => g.code([
          'let bit = self.0[word].trailing_zeros();',
          'self.0[word] &= self.0[word] - 1; // clears that bit',
        ], 330, 740, { s: 32, w: 1260, hl: { 0: io(at(1, 'Counting'), at(1, 'and one more'), 0.3), 1: io(at(1, 'and one more'), at(1, 'Once we'), 0.3) } }));
        g.note('deletes: ~476k → ~583k per second', p(b(2)), C.green);
      },
    },
    {
      id: 'results', title: 'Does it work?',
      screen: 'the paper’s table as two charts, then my own rough numbers, kept apart',
      beats: [
        'Does it work? These are the paper’s numbers, for their version: a hundred million items, half the operations updates.',
        'Recovery takes 0.6 seconds. FASTER needs 28, and KVell 92. LMDB is practically instant.',
        'On throughput, it does 391 thousand operations a second, about twice LMDB and RocksDB. Masstree is far ahead at 1.1 million, but it pays for that at recovery.',
        'CedrusDB isn’t the best at either. It’s good at both.',
        'And mine? On a laptop, with a small data set, about two million gets a second on one thread, sixteen million on eight. A different test, so don’t compare them.',
      ],
      draw({ g, t, b, at, p, io }) {
        g.a(1 - p(b(4), 0.5), () => {
          const R = [['CedrusDB', 0.645, '0.6 s', 'Recovery'], ['FASTER', 28.16, '28 s', 'FASTER'], ['KVell', 91.9, '92 s', 'and KVell'], ['LMDB', 0.003, '0.003 s', 'LMDB'], ['RocksDB', 0.267, '0.3 s', 'LMDB'], ['Masstree', 33.5, '~34 s', 'LMDB']];
          const T = [['CedrusDB', 391, '391k', 'it does'], ['FASTER', 446, '446k', 'about twice'], ['KVell', 410, '410k', 'about twice'], ['LMDB', 198, '198k', 'about twice'], ['RocksDB', 186, '186k', 'about twice'], ['Masstree', 1123, '1,123k', 'Masstree']];
          const col = n => n === 'CedrusDB' ? C.rose : C.dim;
          g.a(p(b(0)), () => {
            g.text('recovery (less is better)', 110, 200, { s: 34, w: 700, c: C.green });
            g.text('operations per second (more is better)', 1010, 200, { s: 34, w: 700, c: C.green });
          });
          bars(g, R.map(([n, v, s, ph]) => ({ n, v, s, c: col(n), q: p(at(1, ph), 0.9) })), 110, 290, { max: 92, width: 430, label: 190 });
          bars(g, T.map(([n, v, s, ph]) => ({ n, v, s, c: col(n), q: p(at(2, ph), 0.9) })), 1010, 290, { max: 1123, width: 440, label: 190 });
          g.mid('paper, Table 1: 100M items, 128-byte values, YCSB 50% updates. FASTER on disk; Masstree recovery extrapolated.', CX, 885, { s: 25, c: C.dim, a: p(0.8) });
          g.note('not the best at either, good at both', p(at(3, 'It’s good')), C.rose);
        });
        g.a(p(b(4) + 0.4), () => {
          g.mid('my version: gets per second', CX, 230, { s: 40, w: 600 });
          bars(g, [
            { n: '1 thread', v: 2.4, s: '~2.4 million', c: C.blue, q: p(at(4, 'about two'), 0.8) },
            { n: '8 threads', v: 16, s: '~16 million', c: C.green, q: p(at(4, 'sixteen'), 1) },
          ], 210, 380, { max: 16, width: 950, step: 170, h: 110, label: 260 });
          g.mid('200,000 small keys, all in memory, rough test on a laptop', CX, 740, { s: 30, c: C.muted });
          g.note('a different test: don’t compare it with the paper', p(at(4, 'A different')), C.gold);
        });
      },
    },
    {
      id: 'limits', title: 'Limits, and what to remember',
      screen: 'what the design can’t do, what I skipped, and the takeaway',
      beats: [
        'The limits. There are no range queries. And the paper says it’s weaker when you only write, or when the data is much bigger than memory.',
        'I also skipped parts: the paper’s own page replacement, Linux async I/O, and finer locking for batches.',
        'If you remember one thing: one simple structure made everything else simple.',
        'Fixed-size nodes made allocation easy. No rebalancing made locking easy. And offsets instead of pointers made recovery easy.',
        'That’s how a database fits in two thousand lines. Thanks for watching.',
      ],
      draw({ g, t, b, at, p, io }) {
        g.a(1 - p(b(2), 0.5), () => {
          const list = (x, title, c, rows, bi) => {
            g.rise(p(b(bi)), () => {
              g.box(x, 220, 800, 560, { f: C.panel, st: c, lw: 3, r: 20 });
              g.text(title, x + 50, 290, { s: 44, w: 700, c });
            });
            rows.forEach(([s, ph], i) => g.rise(p(at(bi, ph)), () => {
              g.circle(x + 62, 410 + i * 120, 9, { f: c });
              g.text(s, x + 96, 410 + i * 120, { s: 38 });
            }));
          };
          list(130, 'limits of the design', C.red, [['no range queries', 'no range'], ['weaker at write-only work', 'when you only'], ['weaker when data ≫ memory', 'or when the data']], 0);
          list(990, 'what I skipped', C.gold, [['own page replacement', 'the paper’s own'], ['Linux async I/O', 'Linux'], ['finer locking for batches', 'and finer']], 1);
        });
        g.a(io(b(2), b(4)), () => {
          g.rise(p(at(2, 'one simple')), () => g.mid('one simple structure', CX, 260, { s: 76, w: 700, c: C.rose }));
          [['same-size nodes', 'easy allocation', 'Fixed-size', C.blue], ['no rebalancing', 'easy locking', 'No rebalancing', C.gold], ['offsets, not pointers', 'easy recovery', 'And offsets', C.green]].forEach(([a, z, ph, c], i) => {
            const x = 380 + i * 580, q = p(at(3, ph));
            g.arrow([[CX, 320], [CX, 370], [x, 370], [x, 442]], { c: C.muted, q });
            g.rise(q, () => {
              g.tag(a, x, 500, { s: 38, c, st: c, minW: 460, h: 104 });
              g.arrow([[x, 565], [x, 660]], { c });
              g.tag(z, x, 725, { s: 42, f: c, c: C.bg, minW: 460, h: 110 });
            });
          });
        });
        g.a(p(b(4)), () => {
          g.mid('CedrusDB', CX, 400, { s: 130, w: 700 });
          g.mid('a database in about 2,000 lines of Rust', CX, 530, { s: 46, c: C.rose, w: 600 });
          g.mid('paper: arxiv.org/abs/2005.13762', CX, 640, { s: 34, c: C.muted, mono: true });
          g.mid('Thanks for watching', CX, 770, { s: 38, c: C.muted, a: p(at(4, 'Thanks')) });
        });
      },
    },
  ],
};
