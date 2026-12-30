import { C, W, clamp, ease, mix, lerp } from './engine.mjs';

const CX = W / 2;

/** A room of 256 doors, 16 to a row. Returns the centre of a door. */
const doorAt = (x, y, size, i) => [x + (i % 16 + 0.5) * size / 16, y + (Math.floor(i / 16) + 0.5) * size / 16];
function room(g, x, y, size, { lit = {}, numbers = true, q = 1, st = C.line } = {}) {
  const d = size / 16;
  g.box(x - 14, y - 14, size + 28, size + 28, { f: C.panel, st });
  for (let i = 0; i < 256; i++) {
    const a = ease(q * 2.2 - (i / 256) * 1.2);
    if (a <= 0) continue;
    const [cx, cy] = doorAt(x, y, size, i), c = lit[i];
    g.box(cx - d * 0.4, cy - d * 0.43, d * 0.8, d * 0.86, { f: c ?? C.panel2, r: 4, a });
    if (numbers || c) g.mid(String(i), cx, cy, { s: d * 0.36, c: c ? C.bg : C.dim, w: c ? 700 : 400, a });
  }
}

function numbers(g, list, x, y, { q = () => 1, first = C.rose, gap = 130 } = {}) {
  list.forEach((n, i) => g.rise(q(i), () =>
    g.tag(String(n), x + i * gap, y, { s: 40, minW: 112, f: i ? C.panel2 : first, c: i ? C.text : C.bg, w: 700 })));
}

function cabinet(g, x, y, w, h, c = C.muted) {
  g.box(x, y, w, h, { f: C.panel, st: c });
  for (let i = 0; i < 3; i++) {
    const dh = (h - 40) / 3;
    g.box(x + 14, y + 14 + i * (dh + 6), w - 28, dh, { f: C.panel2, r: 8 });
    g.box(x + w / 2 - 34, y + 14 + i * (dh + 6) + dh / 2 - 6, 68, 12, { f: c, r: 6 });
  }
}

function diary(g, x, y, w, h, lines, { reveal = () => 1 } = {}) {
  g.box(x, y, w, h, { f: '#f3ead9', r: 10 });
  g.box(x, y, 26, h, { f: C.rose, r: 10 });
  lines.forEach((l, i) => {
    const q = reveal(i);
    g.a(q, () => {
      g.line(x + 56, y + 112 + i * 74, x + w - 30, y + 112 + i * 74, { c: '#d8cbb2', w: 2 });
      g.text(l, x + 60, y + 82 + i * 74, { s: 32, c: '#3a3032', w: 600 });
    });
  });
}

export default {
  title: 'I built a database from scratch. Here is how it works.',
  seconds: 300,
  scenes: [
    {
      id: 'hook', title: 'Start', bare: true,
      screen: 'a chat reappears after the phone restarts, then the title',
      beats: [
        'Every time you open an app and your messages are still there, a database did that.',
        'I wanted to know how one works, so I built one, from a research paper called CedrusDB.',
        'In the next five minutes, I’ll show you how it works. No background needed.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        g.a(io(0.1, b(1)), () => {
          g.box(CX - 210, 140, 420, 780, { f: '#111011', st: C.line, r: 48, lw: 6 });
          const off = io(b(0) + 0.9, at(0, 'your messages'), 0.25);
          const msgs = [['Are we still on for 7?', 0], ['Yes! See you there', 1], ['Bring the cake', 0], ['Already in the car', 1]];
          msgs.forEach(([m, mine], i) => {
            const q = Math.min(1 - off, t < b(0) + 0.9 ? 1 : p(at(0, 'your messages') + i * 0.28, 0.3));
            g.rise(q, () => {
              const w = g.width(m, { s: 27 }) + 44, x = mine ? CX + 180 - w : CX - 180;
              g.box(x, 260 + i * 110, w, 72, { f: mine ? C.rose : C.panel2, r: 24 });
              g.text(m, x + 22, 296 + i * 110, { s: 27, c: mine ? C.bg : C.text });
            });
          });
          g.mid('restarting…', CX, 520, { s: 28, c: C.dim, a: off });
        });
        g.a(p(b(1), 0.7), () => {
          const up = p(b(2), 0.8) * -70;
          g.mid('How a database works', CX, 430 + up, { s: 104, w: 700 });
          g.rise(p(at(1, 'so I built')), () => g.mid('by building one', CX, 560 + up, { s: 64, c: C.rose, w: 600 }));
          g.rise(p(at(1, 'research paper')), () =>
            g.mid('based on “CedrusDB”, a paper from Cornell University', CX, 660 + up, { s: 34, c: C.muted }));
          const steps = ['finding things', 'not losing things', 'many people at once'];
          steps.forEach((s, i) => g.rise(p(b(2) + 0.3 + i * 0.45), () =>
            g.tag(s, CX + (i - 1) * 440, 770, { s: 36, c: [C.blue, C.green, C.gold][i], minW: 380, h: 88 })));
        });
      },
    },
    {
      id: 'three-things', title: 'What it does',
      screen: 'put, get and delete, using Alice and her phone number',
      beats: [
        'My database does three things.',
        'You can put something in: the name Alice, and her phone number.',
        'You can get it back: give it Alice, and it gives you the number.',
        'And you can delete it.',
        'The name is called the key. What we keep with it is the value. The hard part is doing it fast, and never losing anything.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        const names = ['put', 'get', 'delete'], cs = [C.green, C.blue, C.red];
        names.forEach((n, i) => {
          const on = i === 0 ? io(b(1), b(2)) : i === 1 ? io(b(2), b(3)) : io(b(3), b(4));
          g.rise(p(at(0, 'three things') + i * 0.2), () => {
            g.box(150, 270 + i * 170, 330, 120, { f: C.panel, st: cs[i], lw: 3 });
            g.box(150, 270 + i * 170, 330, 120, { f: cs[i], a: on });
            g.mid(n, 315, 330 + i * 170, { s: 50, w: 700, c: on > 0.5 ? C.bg : cs[i] });
          });
        });
        g.a(p(0.6), () => {
          g.box(1120, 250, 620, 500, { f: C.panel, st: C.line, r: 26, lw: 4 });
          g.mid('database', 1430, 795, { s: 32, c: C.muted });
        });
        const gone = p(b(3) + 0.7), back = p(b(4), 0.5);
        const go = p(at(1, 'the name Alice') + 0.5, 1.1);
        const [x, y] = lerp([760, 330], [1430, 470], go);
        const pair = a => g.a(a, () => {
          g.tag('Alice', x, y - 48, { s: 46, f: C.rose, c: C.bg, minW: 380, h: 88 });
          g.tag('555 0137', x, y + 48, { s: 46, f: C.gold, c: C.bg, minW: 380, h: 88 });
        });
        pair(Math.min(p(at(1, 'the name Alice') - 0.3), Math.max(1 - gone, back)));
        g.cross(1430, 470, 90, p(b(3) + 0.1, 0.5) * (1 - gone) + 0);
        g.a(io(b(2), b(3)), () => {
          const q = p(at(2, 'give it Alice'), 0.8), r = p(at(2, 'it gives you'), 0.9);
          g.tag('Alice ?', mix(620, 930, q), 500, { s: 42, c: C.rose, st: C.rose });
          g.arrow([[1100, 640], [860, 640]], { c: C.gold, q: r });
          g.tag('555 0137', 740, 640, { s: 42, f: C.gold, c: C.bg, a: r });
        });
        g.a(back, () => {
          g.arrow([[1000, 422], [1220, 422]], { c: C.rose, q: p(at(4, 'the key'), 0.5) });
          g.text('key', 890, 422, { s: 48, w: 700, c: C.rose, a: p(at(4, 'the key')) });
          g.arrow([[1000, 518], [1220, 518]], { c: C.gold, q: p(at(4, 'the value'), 0.5) });
          g.text('value', 850, 518, { s: 48, w: 700, c: C.gold, a: p(at(4, 'the value')) });
        });
        g.note('fast, and never loses anything', p(at(4, 'The hard part')));
      },
    },
    {
      id: 'desk-cabinet', title: 'Two places to keep data',
      screen: 'a desk (memory) and a filing cabinet (disk); the power goes and the desk is cleared',
      beats: [
        'Your computer has two places to keep data.',
        'Memory is like your desk. Everything is within reach, so it’s fast. But when the power goes, the desk is wiped clean.',
        'The disk is like a filing cabinet in the next room. It’s safe for years, but every trip is slow.',
        'A good database wants both: the speed of the desk, and the safety of the cabinet.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        const dark = io(at(1, 'the power goes'), b(2), 0.3);
        const wiped = Math.min(p(at(1, 'wiped clean'), 0.5), 1 - p(b(3), 0.5));
        g.a(p(b(0) + 0.4) * (1 - dark * 0.7), () => {
          g.mid('Memory', 520, 230, { s: 54, w: 700, c: C.blue });
          g.box(200, 620, 640, 34, { f: C.blue, r: 8 });
          g.box(240, 654, 26, 170, { f: C.blue, r: 4 });
          g.box(774, 654, 26, 170, { f: C.blue, r: 4 });
          [['Alice', 290, 0], ['Bob', 460, 1], ['Mia', 630, 2]].forEach(([n, x, i]) => {
            const q = p(b(1) + 0.6 + i * 0.25) * (1 - wiped);
            g.a(q, () => {
              g.box(x, 480, 130, 138, { f: C.gold, r: 6 });
              g.mid(n, x + 65, 548, { s: 32, w: 700, c: C.bg });
            }, wiped * 80 * (i - 1), -wiped * 90);
          });
          g.mid('like your desk', 520, 300, { s: 34, c: C.muted, a: p(b(1)) });
        });
        g.a(dark, () => g.bolt(520, 420, 1.4, C.red));
        g.a(p(b(0) + 0.9), () => {
          g.mid('Disk', 1400, 230, { s: 54, w: 700, c: C.green });
          g.mid('like a filing cabinet in the next room', 1400, 300, { s: 34, c: C.muted, a: p(b(2)) });
          cabinet(g, 1260, 370, 280, 454, C.green);
        });
        const trip = clamp((t - at(2, 'but every trip')) / (b(3) - at(2, 'but every trip')));
        const back = trip < 0.5 ? trip * 2 : 2 - trip * 2;
        g.a(io(at(2, 'but every trip'), b(3), 0.3), () => {
          g.person(mix(900, 1200, ease(back)), 780, 1.3, C.gold);
        });
        g.a(p(at(1, 'so it’s fast')), () => g.tag('fast', 380, 880, { c: C.green, s: 34 }));
        g.a(p(at(1, 'wiped clean')), () => g.tag('forgets', 660, 880, { c: C.red, s: 34 }));
        g.a(p(at(2, 'safe for years')), () => g.tag('safe', 1270, 880, { c: C.green, s: 34 }));
        g.a(p(at(2, 'is slow')), () => g.tag('slow', 1530, 880, { c: C.red, s: 34 }));
        g.note('we want the speed of the desk and the safety of the cabinet', p(at(3, 'the speed')), C.rose);
      },
    },
    {
      id: 'names-to-numbers', title: 'Finding things',
      screen: 'searching a long list, then names turning into numbers (these are the real hashes)',
      beats: [
        'First problem: finding things. Imagine ten million names in one long list. To find Alice, you may have to check every one.',
        'So we turn each name into numbers, with a hash function. It’s a bit of maths whose results look random.',
        'Alice always becomes 137, 48, 223, and so on. Bob becomes 88, 28, 182. Same name, same numbers, every time.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        g.a(io(0.4, b(1)), () => {
          const names = ['Zoe', 'Omar', 'Lily', 'Dev', 'Ruby', 'Hugo', 'Nina', 'Sam', 'Tara', 'Leo', 'Iris', 'Jack'];
          const from = at(0, 'To find Alice'), scan = Math.max(0, t - from) * 5.5;
          for (let i = 0; i < 9; i++) {
            const k = Math.floor(scan) + i, y = 230 + (i - scan % 1) * 82, a = clamp(Math.min(y - 170, 860 - y) / 60);
            const now = i === 4 && t > from;
            g.box(CX - 420, y, 520, 70, { f: now ? C.rose : C.panel, a });
            g.text(names[(k * 7) % 12], CX - 380, y + 35, { s: 34, c: now ? C.bg : C.text, a, w: 600 });
            g.text(`#${(k + 1).toLocaleString('en-US')}`, CX + 70, y + 35, { s: 26, c: now ? C.bg : C.dim, a, al: 'right' });
          }
          g.a(p(from), () => {
            g.text('Alice?', CX + 170, 590, { s: 56, w: 700, c: C.rose });
            g.text('no… no… no…', CX + 170, 660, { s: 38, c: C.muted });
          });
        });
        g.a(p(b(1), 0.5), () => {
          const row = (name, nums, y, t0, c, early = t0 - 0.4) => {
            g.rise(p(early), () => g.tag(name, 330, y, { s: 52, f: c, c: C.bg, minW: 260, h: 110 }));
            g.arrow([[480, y], [640, y]], { q: p(early + 0.4, 0.4), c });
            g.arrow([[1010, y], [1130, y]], { q: p(t0 + 0.5, 0.4), c });
            numbers(g, nums, 1210, y, { q: i => p(t0 + 0.8 + i * 0.35, 0.4), first: c, gap: 145 });
          };
          g.a(p(at(1, 'a hash function')), () => {
            g.box(650, 300, 350, 480, { f: C.panel, st: C.gold, r: 24, lw: 4 });
            g.mid('hash', 825, 510, { s: 60, w: 700, c: C.gold });
            g.mid('function', 825, 580, { s: 60, w: 700, c: C.gold });
            for (let i = 0; i < 5; i++) g.circle(725 + i * 50, 660, 9, { f: C.gold, a: 0.3 + 0.7 * Math.abs(Math.sin(t * 3 + i)) });
          });
          row('Alice', [137, 48, 223, 155], 400, at(2, 'Alice'), C.rose, at(1, 'a bit of maths'));
          row('Bob', [88, 28, 182, 148], 680, at(2, 'Bob'), C.blue, at(1, 'whose results'));
          g.a(p(at(2, 'Bob')), () => g.text('…', 1740, 680, { s: 50, c: C.muted }));
          g.a(p(at(2, 'and so on')), () => g.text('…', 1740, 400, { s: 50, c: C.muted }));
        });
        g.note('same name, same numbers, every time', p(at(2, 'Same name')), C.gold);
      },
    },
    {
      id: 'doors', title: 'Follow the numbers',
      screen: 'a room of 256 doors; Bob and Mia share door 88 until a second room separates them',
      beats: [
        'Now picture a room with 256 numbered doors.',
        'Alice’s first number is 137. So we walk to door 137 and leave her data there. To find it later, we go straight to that door. No searching.',
        'But Bob and Mia both get door 88.',
        'That’s why we have more numbers. Behind door 88, we build another room. Bob’s second number is 28, and Mia’s is 56. So now they’re apart.',
        'And every room multiplies the doors by 256. Three rooms deep, that’s more than sixteen million.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        const X = 130, Y = 175, S = 740, d137 = doorAt(X, Y, S, 137), d88 = doorAt(X, Y, S, 88);
        const lit = {};
        if (t > at(1, 'So we walk') + 0.8) lit[137] = C.rose;
        if (t > at(2, 'Bob and Mia') + 0.8) lit[88] = C.gold;
        g.a(1 - p(b(4), 0.5), () => {
          room(g, X, Y, S, { lit, q: clamp((t - 0.3) / 1.6) });
          g.a(io(b(1), b(2)), () => {
            g.tag('Alice', 1080, 300, { s: 50, f: C.rose, c: C.bg, minW: 240, h: 96 });
            numbers(g, [137, 48, 223], 1290, 300, { q: i => p(b(1) + 0.3 + i * 0.2) });
            const walk = p(at(1, 'So we walk'), 0.9);
            g.arrow([[1290, 370], [1290, d137[1]], [d137[0] + 30, d137[1]]], { c: C.rose, q: walk, w: 6 });
            g.a(p(at(1, 'leave her data')), () => g.tag('door 137: 555 0137', 1290, 640, { s: 38, f: C.gold, c: C.bg }));
            g.a(p(at(1, 'No searching')), () => {
              g.mid('no searching', 1290, 780, { s: 52, w: 700, c: C.green });
            });
          });
          g.a(io(b(2), at(3, 'Behind door 88'), 0.4), () => {
            [['Bob', 88, 28, C.blue], ['Mia', 88, 56, C.green]].forEach(([n, a, z, c], i) => {
              const y = 330 + i * 190, t0 = at(2, 'Bob and Mia') + i * 0.35;
              g.a(p(t0), () => {
                g.tag(n, 1150, y, { s: 50, f: c, c: C.bg, minW: 200, h: 96 });
                numbers(g, [a, z], 1350, y, { first: C.gold });
              });
              g.arrow([[1030, y], [d88[0] + 30, d88[1]]], { c, q: p(t0 + 0.3, 0.7), w: 6 });
            });
          });
          const q = p(at(3, 'Behind door 88'), 1.4);
          g.a(q, () => {
            const x2 = 1110, y2 = 230, s2 = 620, l2 = {};
            g.arrow([[d88[0] + 28, d88[1]], [x2 - 22, y2 + 140]], { c: C.gold, w: 6, q });
            if (t > at(3, 'Bob’s second')) l2[28] = C.blue;
            if (t > at(3, 'Mia’s is')) l2[56] = C.green;
            room(g, x2, y2, s2, { lit: l2, q: clamp((t - at(3, 'Behind door 88')) / 1.5), st: C.gold });
            g.mid('the room behind door 88', x2 + s2 / 2, y2 - 48, { s: 30, c: C.gold });
            [[28, 'Bob', C.blue, 0], [56, 'Mia', C.green, 0]].forEach(([i, n, c]) => {
              const [dx, dy] = doorAt(x2, y2, s2, i);
              g.a(p(at(3, i === 28 ? 'Bob’s second' : 'Mia’s is')), () => {
                const ly = i === 28 ? y2 + 300 : y2 + 300;
                g.arrow([[dx, ly - 34], [dx, dy + 24]], { c, w: 5 });
                g.tag(n, dx, ly, { s: 36, f: c, c: C.bg });
              });
            });
          });
        });
        g.a(p(b(4) + 0.3), () => {
          const rows = [['1 room', '256 doors', 256], ['2 rooms deep', '65,536 doors', 65536], ['3 rooms deep', '16,777,216 doors', 16777216]];
          rows.forEach(([a, z], i) => {
            const q = p([at(4, 'every room'), at(4, 'multiplies'), at(4, 'Three rooms')][i]);
            g.rise(q, () => {
              const w = [300, 760, 1500][i] * q;
              g.box(CX - w / 2, 250 + i * 210, w, 130, { f: [C.panel2, C.panel2, C.rose][i] });
              g.mid(z, CX, 315 + i * 210, { s: [38, 52, 72][i], w: 700, c: i === 2 ? C.bg : C.text });
              g.mid(a, CX, 410 + i * 210, { s: 28, c: C.muted });
            });
          });
        });
      },
    },
    {
      id: 'lazy', title: 'Be lazy',
      screen: 'nearly empty rooms, then names sharing a door until the list is too long',
      beats: [
        'There’s one catch: rooms take space. Build one every time two names share a door, and most will be nearly empty.',
        'So the paper has a lovely trick: be lazy. Let a few names share a door, as a short list.',
        'Only when that list gets too long do we build the room, and spread them out.',
        'In the paper’s test, with a hundred million items, letting lists grow from four names to sixteen shrank the rooms from 23 gigabytes to 144 megabytes.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        g.a(io(0.3, b(1)), () => {
          for (let i = 0; i < 10; i++) {
            const x = 190 + (i % 5) * 320, y = 220 + Math.floor(i / 5) * 350;
            g.a(p(at(0, 'Build one') + i * 0.18), () =>
              room(g, x, y, 250, { numbers: false, lit: { [(i * 53 + 28) % 256]: C.rose, [(i * 97 + 56) % 256]: C.rose } }));
          }
          g.note('2 doors used, 254 empty', p(at(0, 'most will')), C.red);
        });
        g.a(io(b(1), b(3)), () => {
          const names = ['Bob', 'Mia', 'Omar', 'Zoe', 'Hugo'], cs = [C.blue, C.green, C.gold, C.rose, C.muted];
          const grow = p(at(2, 'do we build'), 1.0);
          g.box(170, 380, 170, 250, { f: C.gold, r: 10 });
          g.circle(310, 510, 9, { f: C.bg });
          g.mid('88', 255, 450, { s: 56, w: 700, c: C.bg });
          g.a(grow, () => room(g, 960, 200, 660, { q: clamp((t - at(2, 'do we build')) / 1.2), numbers: true, st: C.gold }));
          g.arrow([[345, 505], [930, 505]], { c: C.gold, w: 6, q: grow });
          names.forEach((n, i) => {
            const t0 = i < 3 ? at(1, 'Let a few names') + i * 0.5 : at(2, 'Only when') + (i - 3) * 0.6;
            const from = [530 + (i % 5) * 230, 505], to = doorAt(960, 200, 660, [28, 56, 131, 185, 226][i]);
            const m = p(at(2, 'spread them') + i * 0.12, 0.8), [x, y] = lerp(from, to, m);
            if (i) g.a(p(t0) * (1 - grow), () => g.line(from[0] - 145, 505, from[0] - 82, 505, { c: C.muted }));
            g.a(p(t0), () => g.tag(n, x, y, { s: 36, f: cs[i], c: C.bg, minW: mix(150, 90, m) }));
          });
          g.a(p(at(1, 'Let a few names')) * (1 - grow), () => g.line(345, 505, 450, 505, { c: C.muted }));
          g.note('a few names can share a door', io(at(1, 'as a short list'), b(2)));
          g.note('too long: time for a new room', io(at(2, 'gets too long'), at(2, 'spread them') + 0.4), C.red);
        });
        g.a(p(b(3)), () => {
          const q = p(at(3, 'from 23'), 0.9), r = p(at(3, 'to 144'), 0.9);
          g.mid('space taken by the rooms, 100 million items', CX, 230, { s: 36, c: C.muted });
          g.text('lists of up to 4', 180, 370, { s: 34, c: C.muted });
          g.box(180, 410, 1560 * q, 130, { f: C.red });
          g.text('more than 23 GB', 220, 475, { s: 52, w: 700, c: C.bg, a: q });
          g.text('lists of up to 16', 180, 640, { s: 34, c: C.muted });
          g.box(180, 680, 10 * r, 130, { f: C.green, r: 3 });
          g.text('144 MB', 225, 745, { s: 72, w: 700, c: C.green, a: r });
          g.note('about 160 times smaller', p(at(3, 'megabytes')), C.green);
        });
      },
    },
    {
      id: 'diary', title: 'Not losing things',
      screen: 'the power fails halfway; a diary lets us finish the job',
      beats: [
        'Next problem. The power goes out, halfway through a change.',
        'The file is now half old and half new. That’s a broken database.',
        'The fix is to keep a diary. Before we touch the main file, we write down what we’re about to do, and make sure it’s safely on disk.',
        'If the power fails, we open the diary and do those steps again. Doing one twice is fine: each just says, set this to that.',
        'And if the last line is half written? Each entry has a seal, called a checksum. If the seal is broken, we ignore it. So every change happens completely, or not at all.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        const file = (x, half, done, a = 1) => g.a(a, () => {
          g.box(x, 330, 520, 330, { f: C.panel, st: half > 0.5 ? C.red : C.green, lw: 4 });
          g.mid('main file', x + 260, 710, { s: 34, c: C.muted });
          ['Alice', 'Bob'].forEach((n, i) => {
            const fresh = i === 0 ? Math.max(half, done) : done;
            g.text(n, x + 50, 420 + i * 140, { s: 42, w: 600 });
            g.tag('old', x + 370, 420 + i * 140, { s: 38, minW: 190, c: C.muted, a: 1 - fresh });
            g.tag('new', x + 370, 420 + i * 140, { s: 38, minW: 190, f: C.gold, c: C.bg, a: fresh });
          });
        });
        g.a(1 - p(b(2), 0.5), () => {
          file(700, p(at(0, 'halfway')), 0);
          g.a(p(at(0, 'halfway') + 0.6, 0.3), () => g.bolt(560, 490, 1.7, C.red));
          g.note('half old, half new', p(at(1, 'half old')), C.red);
        });
        g.a(p(b(2) + 0.2), () => {
          const again = p(at(3, 'do those steps'), 0.8);
          diary(g, 170, 250, 720, 480, ['1.  set Alice to new', '2.  set Bob to new', '3.  set Mia to n'], {
            reveal: i => i < 2 ? p(at(2, 'we write down') + i * 0.7) : p(b(4) + 0.2),
          });
          g.mid('diary', 530, 780, { s: 34, c: C.muted });
          file(1180, 0, again);
          g.arrow([[930, 490], [1150, 490]], { c: C.green, w: 6, q: again });
          g.a(1 - p(b(4), 0.3), () => g.tick(830, 680, 26, p(at(2, 'safely on disk'), 0.5), '#2c8a55'));
          g.text('safe on disk', 610, 680, { s: 30, c: '#2c8a55', w: 700, a: p(at(2, 'safely on disk')) * (1 - p(b(4), 0.3)) });
          g.a(io(at(3, 'the power fails'), at(3, 'do those steps') + 0.4, 0.3), () => g.bolt(1040, 330, 1.3, C.red));
          [0, 1].forEach(i => g.a(p(at(4, 'Each entry has') + i * 0.15), () => {
            g.circle(770, 330 + i * 74, 24, { f: C.green });
            g.tick(770, 330 + i * 74, 11, 1, C.bg);
          }));
          g.a(p(at(4, 'If the seal')), () => {
            g.circle(770, 478, 24, { f: C.red });
            g.line(761, 469, 779, 487, { c: C.bg, w: 6 });
            g.line(779, 469, 761, 487, { c: C.bg, w: 6 });
            g.line(230, 482, 520, 482, { c: C.red, w: 6, q: p(at(4, 'we ignore')) });
          });
          g.note('write it down first, then do it', io(at(2, 'Before we touch'), b(3)));
          g.note('doing it twice changes nothing', io(at(3, 'Doing one'), b(4)));
          g.note('completely, or not at all', p(at(4, 'So every change')), C.green);
        });
      },
    },
    {
      id: 'helper', title: 'A helper in the background',
      screen: 'you write in the diary, a helper copies pages to the main file',
      beats: [
        'Writing in the diary is quick, because we only add to the end. Updating the main file is slower, because we jump around.',
        'So a helper in the background does that. You keep going. The helper copies finished changes into the main file, then throws the old diary away.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        g.a(p(0.3), () => {
          g.person(200, 420, 1.7, C.rose, 'you');
          const n = Math.min(6, Math.floor(Math.max(0, t - b(0)) * 1.1));
          g.box(420, 270, 440, 420, { f: '#f3ead9', r: 10 });
          g.box(420, 270, 22, 420, { f: C.rose, r: 10 });
          for (let i = 0; i < 6; i++) {
            const k = clamp((t - b(0)) * 1.1 - i);
            const cleared = p(at(1, 'then throws'), 0.8);
            g.box(480, 310 + i * 60, 330 * k * (1 - cleared), 26, { f: '#b9a98c', r: 6 });
          }
          if (t > at(1, 'then throws') + 0.8) for (let i = 0; i < 2; i++)
            g.box(480, 310 + i * 60, 330 * clamp((t - at(1, 'then throws') - 0.8) * 1.2 - i), 26, { f: C.rose, r: 6 });
          g.arrow([[270, 440], [405, 440]], { c: C.rose });
          g.mid('diary: add to the end', 640, 750, { s: 32, c: C.muted });
        });
        const X = 1360, Y = 270, cell = 105;
        const hot = Math.floor(t * 1.6), cells = [5, 10, 3, 12, 0, 7, 14, 9];
        g.a(p(at(0, 'Updating')), () => {
          for (let i = 0; i < 16; i++) {
            const order = cells.indexOf(i), done = order >= 0 ? p(at(1, 'The helper copies') + order * 0.35, 0.3) : 0;
            const look = t < b(1) && cells[hot % 8] === i;
            const x = X + (i % 4) * cell, y = Y + Math.floor(i / 4) * cell;
            g.box(x, y, cell - 12, cell - 12, { f: C.panel2, st: look ? C.gold : null });
            g.box(x, y, cell - 12, cell - 12, { f: C.green, a: done });
          }
          g.mid('main file: jump around', X + 204, 750, { s: 32, c: C.muted });
        });
        g.a(p(b(1)), () => {
          const c = t > at(1, 'The helper copies') ? (Math.sin((t - at(1, 'The helper copies')) * 2.6 - 1.57) + 1) / 2 : 0;
          g.person(mix(960, 1240, c), 460, 1.7, C.green, 'helper');
        });
        g.note('you don’t wait for the slow part', p(at(1, 'You keep going')), C.green);
      },
    },
    {
      id: 'many-people', title: 'Many people at once',
      screen: 'one key and a queue, then one lock per room',
      beats: [
        'Last problem: lots of people at once. One key for the whole building is safe, but everyone waits in a queue.',
        'Instead, each room gets its own lock. People who are only reading can be in a room together. Only someone making a change needs it alone.',
        'So people in different rooms rarely get in each other’s way.',
        'In a rough test on my laptop, one reader does about two million lookups a second. Eight readers together do about sixteen million.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        g.a(io(0.3, b(1)), () => {
          g.box(1160, 270, 480, 480, { f: C.panel, st: C.gold, lw: 5, r: 20 });
          g.padlock(1400, 480, 2.6);
          g.mid('one key', 1400, 640, { s: 40, w: 600, c: C.gold });
          for (let i = 0; i < 7; i++) g.a(p(at(0, 'lots of people') + i * 0.18), () =>
            g.person(1040 - i * 135, 560, 1.5, i ? C.dim : C.rose));
          g.note('safe, but slow', p(at(0, 'but everyone')), C.red);
        });
        g.a(io(b(1), b(3)), () => {
          const rooms = [[CX, 200], [480, 500], [CX, 500], [1440, 500]];
          rooms.forEach(([x, y], i) => {
            if (i) g.arrow([[CX, 400], [CX, 445], [x, 445], [x, 495]], { c: C.line, w: 4 });
            const write = i === 3;
            g.box(x - 190, y, 380, 200, { f: C.panel, st: write && t > at(1, 'Only someone') ? C.gold : C.blue, lw: 4 });
            g.a(p(at(1, 'its own lock') + i * 0.12), () => g.padlock(x + 152, y + 46, 0.75, write && t > at(1, 'Only someone') ? C.gold : C.dim, write && t > at(1, 'Only someone') ? 0 : 1));
          });
          [[400, 600], [480, 600], [560, 600], [CX - 40, 300], [CX + 40, 300]].forEach(([x, y], i) =>
            g.a(p(at(1, 'People who') + i * 0.2), () => g.person(x, y, 1.15, C.blue)));
          g.a(p(at(1, 'Only someone')), () => g.person(1440, 600, 1.15, C.gold));
          g.mid('reading, together', 480, 745, { s: 30, c: C.blue, a: p(at(1, 'can be in')) });
          g.mid('changing, alone', 1440, 745, { s: 30, c: C.gold, a: p(at(1, 'Only someone')) });
          g.note('different rooms, no waiting', p(b(2)), C.green);
        });
        g.a(p(b(3)), () => {
          g.mid('lookups per second', CX, 210, { s: 38, c: C.muted });
          [['1 reader', '2.4 million', 2.4, at(3, 'one reader'), C.blue], ['8 readers', '16 million', 16, at(3, 'Eight readers'), C.green]].forEach(([l, v, n, t0, c], i) => {
            const q = p(t0, 1.1), y = 340 + i * 250;
            g.text(l, 200, y + 65, { s: 42, w: 600, a: p(t0) });
            g.box(460, y, n / 16 * 900 * q, 130, { f: c });
            g.text(v, 490 + n / 16 * 900 * q, y + 65, { s: 52, w: 700, c, a: q });
          });
          g.mid('rough test, small data set, my laptop', CX, 880, { s: 28, c: C.dim });
        });
      },
    },
    {
      id: 'recap', title: 'The whole thing',
      screen: 'the six ideas, one by one',
      beats: [
        'So that’s a whole database. Turn a name into numbers. Follow the numbers through the doors. Be lazy about building rooms.',
        'Write it in the diary first. Let a helper tidy up. And give every room its own lock.',
        'It’s about two thousand lines of code, and none of it is magic.',
        'For the file layout, the crash cases and the locks, watch the longer video. Thanks for watching.',
      ],
      draw({ g, t, b, at, p, io, end }) {
        const items = [
          ['1', 'Name → numbers', 0, 'Turn a name', C.gold], ['2', 'Follow the doors', 0, 'Follow', C.rose], ['3', 'Be lazy', 0, 'Be lazy', C.blue],
          ['4', 'Diary first', 1, 'Write it', C.green], ['5', 'A helper tidies up', 1, 'Let a helper', C.gold], ['6', 'A lock per room', 1, 'And give', C.rose],
        ];
        g.a(1 - p(b(3), 0.5), () => {
          items.forEach(([n, s, i, ph, c], k) => g.rise(p(at(i, ph)), () => {
            const x = 150 + (k % 3) * 550, y = 230 + Math.floor(k / 3) * 300;
            g.box(x, y, 510, 250, { f: C.panel, st: c, lw: 3, r: 22 });
            g.text(n, x + 40, y + 75, { s: 60, w: 700, c });
            g.text(s, x + 40, y + 175, { s: 46, w: 600 });
          }));
          g.note('about 2,000 lines of code, and no magic', p(b(2)), C.text);
        });
        g.a(p(b(3) + 0.3), () => {
          g.mid('Want the details?', CX, 420, { s: 92, w: 700 });
          g.mid('Watch part two: CedrusDB for engineers', CX, 550, { s: 48, c: C.rose, w: 600 });
          g.mid('Thanks for watching', CX, 700, { s: 38, c: C.muted, a: p(at(3, 'Thanks')) });
        });
      },
    },
  ],
};
