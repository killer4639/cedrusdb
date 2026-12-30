// node make.mjs <beginner|senior>                   render the silent video, clips, script, subtitles
// node make.mjs <beginner|senior> --voice <folder>  fit the video to recordings 01.*, 02.*, ...
// node make.mjs <beginner|senior> --stills <folder> [scene]  save sample frames, for checking
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { schedule, renderer, FPS, W, H } from './engine.mjs';

const [name, mode, dir, only] = process.argv.slice(2);
if (!['beginner', 'senior'].includes(name)) throw Error('usage: node make.mjs <beginner|senior> [--voice <folder>]');
const { default: video } = await import(`./${name}.mjs`);
const here = import.meta.dirname, out = path.join(here, '..', name);
const nn = i => String(i + 1).padStart(2, '0');
const ffmpeg = args => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });

let recordings;
if (mode === '--voice' || mode === '--clip') {
  const folder = mode === '--voice' ? dir : process.env.VOICE;
  if (folder) {
    const files = fs.readdirSync(folder);
    recordings = video.scenes.map((s, i) => {
      const file = files.find(f => /^\d+/.test(f) && parseInt(f) === i + 1 && /\.(wav|mp3|m4a|aac|flac|ogg|mp4|mov|mkv)$/i.test(f));
      if (!file) throw Error(`no recording ${nn(i)}.* in ${folder} (scene: ${s.title})`);
      const full = path.resolve(folder, file);
      const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', full]));
      return { full, seconds };
    });
  }
}
const plan = schedule(video, recordings?.map(r => r.seconds));

if (mode === '--stills') stills();
else if (mode === '--clip') await clip(plan.scenes[Number(dir)], only);
else await all();

function stills() {
  fs.mkdirSync(dir, { recursive: true });
  const draw = renderer(plan);
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  for (const s of plan.scenes) {
    if (only && s.id !== only) continue;
    // Just before each beat ends, when all its animations have finished.
    s.beats.forEach((b, k) => {
      const image = ctx.createImageData(W, H);
      image.data.set(draw(s, b.end));
      ctx.putImageData(image, 0, 0);
      fs.writeFileSync(path.join(dir, `${nn(s.index)}-${k}.jpg`), canvas.toBuffer('image/jpeg', 85));
    });
  }
}

async function clip(s, file) {
  const enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-threads', '2',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, bad) => enc.on('close', c => (c ? bad(Error(`ffmpeg: ${c}`)) : ok())));
  const draw = renderer(plan);
  for (let f = 0; f < s.frames; f++) {
    const frame = Buffer.from(draw(s, f / FPS));
    if (!enc.stdin.write(frame)) await new Promise(r => enc.stdin.once('drain', r));
  }
  enc.stdin.end();
  await done;
}

async function all() {
  const target = recordings ? path.join(out, 'with-voice') : out;
  const clips = path.join(target, 'clips');
  fs.mkdirSync(clips, { recursive: true });
  const files = plan.scenes.map(s => path.join(clips, `${nn(s.index)}-${s.id}.mp4`));
  const queue = plan.scenes.map(s => s.index).sort((a, b) => plan.scenes[b].frames - plan.scenes[a].frames);
  const worker = async () => {
    for (let i; (i = queue.shift()) !== undefined;) {
      await new Promise((ok, bad) => spawn(process.execPath, [import.meta.filename, name, '--clip', i, files[i]], {
        stdio: 'inherit', env: { ...process.env, VOICE: recordings ? path.resolve(dir) : '' },
      }).on('close', c => (c ? bad(Error(`scene ${i + 1} failed`)) : ok())));
      console.log(`scene ${i + 1} done`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, os.cpus().length >> 1) }, worker));

  const list = path.join(target, 'list.txt');
  fs.writeFileSync(list, files.map(f => `file '${f.replaceAll('\\', '/')}'`).join('\n'));
  const full = path.join(target, `${name}.mp4`);
  const joined = ['-f', 'concat', '-safe', '0', '-i', list];
  if (recordings) {
    const inputs = recordings.flatMap(r => ['-i', r.full]);
    const pad = plan.scenes.map((s, i) => `[${i + 1}:a:0]aresample=48000,aformat=channel_layouts=stereo,adelay=${plan.lead * 1000}:all=1,apad,atrim=0:${s.dur}[a${i}]`);
    const merge = `${plan.scenes.map((_, i) => `[a${i}]`).join('')}concat=n=${plan.scenes.length}:v=0:a=1[a]`;
    ffmpeg([...joined, ...inputs, '-filter_complex', [...pad, merge].join(';'), '-map', '0:v', '-map', '[a]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', full]);
  } else {
    ffmpeg([...joined, '-c', 'copy', '-movflags', '+faststart', full]);
    fs.writeFileSync(path.join(target, 'script.md'), script());
  }
  fs.rmSync(list);
  fs.writeFileSync(path.join(target, `${name}.srt`), subtitles());
  console.log(`${full}: ${clock(plan.frames / FPS)}, ${plan.words} words, ${Math.round(plan.wpm)} words/min`);
}

function clock(s) { return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }

function script() {
  const lines = [`# ${video.title}`, '', `${clock(plan.frames / FPS)} long · ${plan.words} words · about ${Math.round(plan.wpm)} words a minute`, '',
    'Each paragraph has its own start time. Leave a short breath between paragraphs.', ''];
  for (const s of plan.scenes) {
    const from = s.from / FPS;
    lines.push(`## ${s.index + 1}. ${s.title} (${clock(from)} to ${clock(from + s.dur)})`, '');
    if (s.screen) lines.push(`*On screen: ${s.screen}*`, '');
    for (const b of s.beats) lines.push(`**${clock(from + b.start)}** ${b.text}`, '');
  }
  return lines.join('\n');
}

function subtitles() {
  const stamp = s => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',');
  const cues = [];
  for (const s of plan.scenes) for (const b of s.beats) {
    const all = b.text.split(' '), n = Math.max(1, Math.round(all.length / 11));
    for (let k = 0; k < n; k++) {
      const [i, j] = [Math.round(all.length * k / n), Math.round(all.length * (k + 1) / n)];
      const at = x => s.from / FPS + b.start + (b.end - b.start) * x / all.length;
      cues.push(`${cues.length + 1}\n${stamp(at(i))} --> ${stamp(at(j))}\n${all.slice(i, j).join(' ')}\n`);
    }
  }
  return cues.join('\n');
}
