// Drawing helpers and timing. A scene is { id, title, beats: [spoken text], draw(s) }.
// Animations are tied to spoken phrases with `at`, so they follow any change of timing.
import { createCanvas } from '@napi-rs/canvas';

export const W = 1920, H = 1080, FPS = 30;
const LEAD = 0.5, TAIL = 0.8, GAP = 0.4;

export const C = {
  bg: '#1c1a1b', panel: '#282526', panel2: '#343031', line: '#4d4748', text: '#f4efea',
  muted: '#a8a09c', dim: '#6d6666', rose: '#fd8ea1', gold: '#fbc04d', green: '#74e3a4',
  blue: '#7fc6ff', red: '#ff6b62',
};
const SANS = 'Segoe UI', MONO = 'Cascadia Code';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const mix = (a, b, p) => a + (b - a) * p;
const words = s => s.split(/\s+/).filter(Boolean).length;

/** Gives every scene a start and length, and every beat its time within the scene. */
export function schedule(video, voice) {
  const total = video.scenes.reduce((n, s) => n + words(s.beats.join(' ')), 0);
  const fixed = video.scenes.reduce((n, s) => n + LEAD + TAIL + GAP * (s.beats.length - 1), 0);
  const perWord = (video.seconds - fixed) / total;
  let start = 0;
  const scenes = video.scenes.map((scene, i) => {
    const counts = scene.beats.map(words);
    const sum = counts.reduce((a, b) => a + b);
    const gaps = GAP * (counts.length - 1);
    const spoken = voice?.[i];
    const rate = spoken ? Math.max(0.05, (spoken - gaps) / sum) : perWord;
    let t = LEAD;
    const beats = counts.map((n, k) => {
      const beat = { text: scene.beats[k], start: t, end: t + n * rate };
      t = beat.end + GAP;
      return beat;
    });
    // Whole frames, without letting rounding add up.
    const from = Math.round(start * FPS);
    start += t - GAP + TAIL;
    const frames = Math.round(start * FPS) - from;
    return { ...scene, index: i, beats, from, frames, dur: frames / FPS };
  });
  return { scenes, wpm: 60 / perWord, frames: Math.round(start * FPS), words: total, lead: LEAD };
}

export function renderer(plan) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  return (scene, t) => {
    const g = new G(ctx);
    ctx.globalAlpha = 1;
    background(ctx, (scene.from / FPS) + t);
    const b = i => {
      if (!scene.beats[i]) throw Error(`${scene.id}: no beat ${i}`);
      return scene.beats[i].start;
    };
    const at = (i, phrase, offset = 0) => {
      b(i);
      const { text, start, end } = scene.beats[i];
      const k = text.indexOf(phrase);
      if (k < 0) throw Error(`${scene.id} beat ${i}: "${phrase}" not found`);
      return start + (end - start) * k / text.length + offset;
    };
    const p = (from, d = 0.6) => ease((t - from) / d);
    const io = (from, to, d = 0.45) => Math.min(p(from, d), 1 - p(to - d, d));
    const fade = Math.min(ease(t / 0.35), ease((scene.dur - t) / 0.35));
    g.a(fade, () => {
      if (!scene.bare) {
        g.text(String(scene.index + 1).padStart(2, '0'), 96, 92, { s: 30, c: C.rose, w: 700 });
        g.text(scene.title, 146, 92, { s: 30, c: C.muted, w: 600 });
      }
      scene.draw({ g, t, b, at, p, io, end: scene.dur });
    });
    const y = H - 8;
    g.box(0, y, W, 8, { f: C.panel, r: 0 });
    g.box(0, y, W * (scene.from + t * FPS) / plan.frames, 8, { f: C.rose, r: 0 });
    return canvas.data();
  };
}

function background(ctx, t) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const glow = (x, y, r, c) => {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, c);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  };
  glow(300 + 120 * Math.sin(t / 19), 120, 900, 'rgba(253,142,161,0.07)');
  glow(1650, 980 + 80 * Math.cos(t / 23), 900, 'rgba(127,198,255,0.05)');
}

const KEYWORDS = /^(let|mut|while|if|else|match|for|in|fn|pub|unsafe|return|const|struct|self|impl|loop|break|as|use)$/;

export class G {
  constructor(ctx) { this.ctx = ctx; }

  /** Draws `fn` with opacity `alpha`, optionally moved by (dx, dy). */
  a(alpha, fn, dx = 0, dy = 0) {
    if (alpha <= 0.002) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.translate(dx, dy);
    fn();
    ctx.restore();
  }

  /** Fades in while rising. */
  rise(q, fn) { this.a(q, fn, 0, (1 - q) * 24); }

  font(s, w, mono) { this.ctx.font = `${w} ${s}px "${mono ? MONO : SANS}"`; }

  width(str, { s = 36, w = 400, mono } = {}) {
    this.font(s, w, mono);
    return this.ctx.measureText(str).width;
  }

  /** `y` is the middle of the text. */
  text(str, x, y, { s = 36, c = C.text, w = 400, al = 'left', mono, a = 1 } = {}) {
    if (a <= 0.002) return;
    const { ctx } = this;
    this.font(s, w, mono);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = c;
    ctx.textAlign = al;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y + s * 0.35);
    ctx.restore();
  }

  mid(str, x, y, o = {}) { this.text(str, x, y, { ...o, al: 'center' }); }

  /** Text in several colours: [[text, colour], ...]. */
  rich(parts, x, y, o = {}) {
    const widths = parts.map(([s]) => this.width(s, o));
    if (o.al === 'center') x -= widths.reduce((a, b) => a + b) / 2;
    parts.forEach(([s, c], i) => {
      this.text(s, x, y, { ...o, c: c ?? C.text, al: 'left' });
      x += widths[i];
    });
  }

  box(x, y, w, h, { f = C.panel, st, r = 14, lw = 2.5, a = 1, dash } = {}) {
    if (a <= 0.002 || w <= 0 || h <= 0) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    if (f) { ctx.fillStyle = f; ctx.fill(); }
    if (st) {
      ctx.strokeStyle = st;
      ctx.lineWidth = lw;
      if (dash) ctx.setLineDash(dash);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** A box with centred text. */
  tag(str, cx, cy, { c = C.text, f = C.panel2, st, s = 32, w = 600, pad = 26, h = s * 1.9, minW = 0, mono, a = 1 } = {}) {
    const bw = Math.max(minW, this.width(str, { s, w, mono }) + pad * 2);
    this.box(cx - bw / 2, cy - h / 2, bw, h, { f, st, a });
    this.mid(str, cx, cy, { s, c, w, mono, a });
    return bw;
  }

  circle(x, y, r, { f, st, lw = 3, a = 1 } = {}) {
    if (r <= 0 || a <= 0.002) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (f) { ctx.fillStyle = f; ctx.fill(); }
    if (st) { ctx.strokeStyle = st; ctx.lineWidth = lw; ctx.stroke(); }
    ctx.restore();
  }

  /** Draws the first `q` of a path, with an arrowhead at its tip. */
  arrow(points, { q = 1, c = C.muted, w = 4, head = 14, dash, a = 1 } = {}) {
    if (q <= 0.002 || a <= 0.002) return;
    const { ctx } = this;
    const seg = points.slice(1).map((e, i) => Math.hypot(e[0] - points[i][0], e[1] - points[i][1]));
    let left = seg.reduce((x, y) => x + y) * q;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.strokeStyle = ctx.fillStyle = c;
    ctx.lineWidth = w;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    let tip = points[0], angle = 0;
    for (let i = 0; i < seg.length && left > 0; i++) {
      const [x0, y0] = points[i], [x1, y1] = points[i + 1];
      const f = Math.min(1, left / seg[i]);
      tip = [mix(x0, x1, f), mix(y0, y1, f)];
      angle = Math.atan2(y1 - y0, x1 - x0);
      ctx.lineTo(...tip);
      left -= seg[i];
    }
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    if (head) {
      ctx.setLineDash([]);
      ctx.translate(...tip);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(-head, -head * 0.62);
      ctx.lineTo(-head, head * 0.62);
      ctx.fill();
    }
    ctx.restore();
  }

  line(x0, y0, x1, y1, o = {}) { this.arrow([[x0, y0], [x1, y1]], { head: 0, ...o }); }

  /** Rust code. `hl` maps line numbers to a highlight strength. */
  code(lines, x, y, { s = 30, w, hl = {}, title } = {}) {
    const lh = s * 1.62, pad = 34, top = title ? 56 : 0;
    const width = w ?? Math.max(...lines.map(l => this.width(l, { s, mono: true }))) + pad * 2;
    this.box(x, y, width, lines.length * lh + pad * 1.4 + top, { f: '#151314', st: C.line });
    if (title) this.text(title, x + pad, y + 38, { s: 23, c: C.dim, mono: true });
    this.font(s, 400, true);
    const cw = this.ctx.measureText('0').width;
    lines.forEach((l, i) => {
      const ly = y + top + pad * 0.7 + lh * (i + 0.5);
      if (hl[i]) this.box(x + 8, ly - lh / 2, width - 16, lh, { f: 'rgba(253,142,161,0.17)', r: 8, a: hl[i] });
      let cx = x + pad;
      for (const [tok] of l.matchAll(/\/\/.*|\s+|\w+|[^\w\s]/g)) {
        const next = l[Math.round((cx - x - pad) / cw) + tok.length];
        const c = tok.startsWith('//') ? C.dim : KEYWORDS.test(tok) ? C.rose
          : /^\d/.test(tok) ? C.gold : /^[A-Z]/.test(tok) ? C.blue
          : /^\w/.test(tok) && next === '(' ? C.green : C.text;
        if (tok.trim()) this.text(tok, cx, ly, { s, c, mono: true });
        cx += cw * tok.length;
      }
    });
    return { w: width, h: lines.length * lh + pad * 1.4 + top };
  }

  /** A trie node: a strip of 256 slots. `marks`: [{ i, c, a }]. */
  node(x, y, w, { h = 56, marks = [], c = C.blue, label, a = 1 } = {}) {
    this.a(a, () => {
      this.box(x, y, w, h, { f: C.panel, st: c, r: 8 });
      for (let i = 1; i < 32; i++) this.line(x + w * i / 32, y + 6, x + w * i / 32, y + h - 6, { c: C.line, w: 1.5 });
      if (label) this.text(label, x, y - 24, { s: 23, c: C.muted });
      for (const m of marks) {
        const cx = slotX(x, w, m.i), mw = m.w ?? 66;
        this.a(m.a ?? 1, () => {
          this.box(cx - mw / 2, y - 4, mw, h + 8, { f: m.c ?? C.rose, r: 8 });
          this.mid(String(m.i), cx, y + h / 2, { s: 27, w: 700, c: C.bg });
        });
      }
    });
  }

  person(x, y, k = 1, c = C.blue, name) {
    const { ctx } = this;
    this.circle(x, y - 34 * k, 18 * k, { f: c });
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.roundRect(x - 27 * k, y - 10 * k, 54 * k, 50 * k, [26 * k, 26 * k, 6 * k, 6 * k]);
    ctx.fill();
    if (name) this.mid(name, x, y + 62 * k, { s: 24 * k, c: C.muted });
  }

  padlock(x, y, k = 1, c = C.gold, open = 0) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.strokeStyle = c;
    ctx.lineWidth = 7;
    ctx.beginPath();
    const up = open * 12;
    ctx.moveTo(-15, -2 - up);
    ctx.lineTo(-15, -18 - up);
    ctx.arc(0, -18 - up, 15, Math.PI, 0);
    ctx.lineTo(15, open > 0.5 ? -14 - up : -2);
    ctx.stroke();
    ctx.restore();
    this.box(x - 25 * k, y - 4 * k, 50 * k, 38 * k, { f: c, r: 7 * k });
    this.circle(x, y + 13 * k, 5 * k, { f: C.bg });
  }

  cross(x, y, k, q = 1) {
    this.line(x - k, y - k, x + k, y + k, { c: C.red, w: 9, q: clamp(q * 2) });
    this.line(x + k, y - k, x - k, y + k, { c: C.red, w: 9, q: clamp(q * 2 - 1) });
  }

  tick(x, y, k, q = 1, c = C.green) {
    this.arrow([[x - k, y], [x - k * 0.25, y + k * 0.75], [x + k, y - k * 0.8]], { c, w: 9, head: 0, q });
  }

  bolt(x, y, k, c = C.gold) {
    const { ctx } = this;
    ctx.fillStyle = c;
    ctx.beginPath();
    [[8, -50], [-28, 8], [-3, 8], [-10, 50], [28, -12], [4, -12]].forEach(([a, b], i) =>
      ctx[i ? 'lineTo' : 'moveTo'](x + a * k, y + b * k));
    ctx.fill();
  }

  /** The main point, along the bottom. */
  note(str, q, c = C.text) {
    this.rise(q, () => this.mid(str, W / 2, 985, { s: 40, w: 600, c }));
  }
}

export const slotX = (x, w, i) => x + w * (i + 0.5) / 256;
export const lerp = ([x0, y0], [x1, y1], q) => [mix(x0, x1, q), mix(y0, y1, q)];
