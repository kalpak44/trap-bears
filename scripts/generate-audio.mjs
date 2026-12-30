// Generates the music and voice files under client/public/audio through OpenRouter.
// Run once by hand (`OPENROUTER_API_KEY=... npm run audio`); the results are committed,
// so neither the build nor the server ever needs the key. Existing files are skipped
// unless --force is given. Needs ffmpeg on PATH.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINES } from '../server/lines.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'client/public/audio');
const KEY = process.env.OPENROUTER_API_KEY;
const FORCE = process.argv.includes('--force');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

const MUSIC_MODEL = 'google/lyria-3-clip-preview';
const VOICE_MODEL = 'openai/gpt-audio-mini';

const STYLE = 'Instrumental only, no vocals. Playful cartoon soundtrack for a kids video game, bright and funny.';
const MUSIC = {
  menu: `${STYLE} Cheerful bouncy lobby theme with ukulele, glockenspiel and soft drums, loopable, medium tempo.`,
  gather: `${STYLE} Sneaky tiptoe theme for exploring a dark maze, pizzicato strings, marimba and bassoon, curious and mischievous, loopable.`,
  hunt: `${STYLE} Silly suspense theme, bouncy tuba and xylophone over a busy drum groove, cartoon chase tension, loopable.`,
  escape: `${STYLE} Fast frantic cartoon chase music, galloping banjo, kazoo melody and snare rolls, exciting race to the finish, loopable.`,
  fight: `${STYLE} Comic martial arts duel theme, taiko drums, playful brass stabs and slide whistle, energetic but goofy, loopable.`,
  victory: `${STYLE} Short triumphant victory fanfare with trumpets, xylophone and cymbal crash, ending with a big cheerful final chord.`,
};
// The victory clip is cut to a jingle; the loops keep their full length.
const TRIM = { victory: 9 };

const VOICE_STYLE =
  'Ты озвучиваешь маленького смешного мультяшного медвежонка в детской игре. ' +
  'Говори по-русски, очень эмоционально, смешно и по-детски. Произнеси ТОЛЬКО эту фразу, без единого лишнего слова:';
const ANNOUNCER_STYLE =
  'Ты весёлый ведущий детского мультшоу. Говори по-русски, бодро и радостно. Произнеси ТОЛЬКО эту фразу, без единого лишнего слова:';
// Trims silence at both ends and caps a line at 3.5 s, so an ad-lib never runs on.
const VOICE_FILTER = [
  'silenceremove=start_periods=1:start_threshold=-45dB',
  'areverse',
  'silenceremove=start_periods=1:start_threshold=-45dB',
  'areverse',
  'afade=t=out:st=3.1:d=0.4',
].join(',');
const ANNOUNCEMENTS = ['Ворота открыты! Время ловушек!', 'Выход открыт! Бегите!'];

async function stream(body) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, stream: true }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const chunks = [];
  let buf = '';
  const decoder = new TextDecoder();
  for await (const part of res.body) {
    buf += decoder.decode(part, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      const msg = JSON.parse(data);
      if (msg.error) throw new Error(JSON.stringify(msg.error));
      for (const c of msg.choices ?? []) if (c.delta?.audio?.data) chunks.push(Buffer.from(c.delta.audio.data, 'base64'));
    }
  }
  if (!chunks.length) throw new Error('no audio in the response');
  return Buffer.concat(chunks);
}

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
}

async function music(name, prompt) {
  const file = path.join(OUT, `${name}.mp3`);
  if (existsSync(file) && !FORCE) return;
  const raw = await stream({ model: MUSIC_MODEL, modalities: ['text', 'audio'], messages: [{ role: 'user', content: prompt }] });
  const tmp = `${file}.src.mp3`;
  writeFileSync(tmp, raw);
  const trim = TRIM[name];
  // 96 kbit/s mono keeps each loop small enough for a phone on mobile data.
  const filters = trim ? ['-t', String(trim), '-af', `afade=t=out:st=${trim - 1.5}:d=1.5`] : [];
  ffmpeg(['-i', tmp, ...filters, '-ac', '1', '-b:a', '96k', file]);
  rmSync(tmp);
  console.log(`music ${name}`);
}

async function voice(text, name, style, voiceName) {
  const file = path.join(OUT, name);
  if (existsSync(file) && !FORCE) return name;
  const pcm = await stream({
    model: VOICE_MODEL,
    modalities: ['text', 'audio'],
    audio: { voice: voiceName, format: 'pcm16' },
    messages: [{ role: 'user', content: `${style} «${text}»` }],
  });
  const tmp = `${file}.pcm`;
  writeFileSync(tmp, pcm);
  ffmpeg(['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', tmp, '-af', VOICE_FILTER, '-t', '3.5', '-b:a', '64k', file]);
  rmSync(tmp);
  console.log(`voice ${name} ${text}`);
  return name;
}

if (!KEY) {
  console.error('OPENROUTER_API_KEY is not set');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

if (!ONLY || ONLY === 'music') {
  for (const [name, prompt] of Object.entries(MUSIC)) await music(name, prompt);
}
if (!ONLY || ONLY === 'voices') {
  const manifestPath = path.join(OUT, 'voices.json');
  const manifest = existsSync(manifestPath) && !FORCE ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
  const lines = [...new Set(Object.values(LINES).flat())];
  // File names are kept per line, so adding a line never reassigns another line's clip.
  const used = new Set(Object.values(manifest));
  let next = 0;
  const freshName = () => {
    while (used.has(`v${String(next).padStart(2, '0')}.mp3`)) next++;
    const name = `v${String(next).padStart(2, '0')}.mp3`;
    used.add(name);
    return name;
  };
  const wanted = new Map([...lines.map((t) => [t, 'coral']), ...ANNOUNCEMENTS.map((t) => [t, 'verse'])]);
  for (const text of Object.keys(manifest)) if (!wanted.has(text)) delete manifest[text];
  for (const [text, voiceName] of wanted) {
    const name = manifest[text] ?? freshName();
    manifest[text] = await voice(text, name, voiceName === 'verse' ? ANNOUNCER_STYLE : VOICE_STYLE, voiceName);
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
