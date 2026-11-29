/**
 * Génère les fichiers audio (Piper TTS, voix en_US) de tout le contenu.
 *
 * - Clips : voir scripts/lib/audio-clips.ts.
 * - Synthèse : Piper (environnement Python isolé dans tools/piper/, non commité).
 * - Encodage : MP3 mono 32 kb/s (lamejs), compatible iOS, ~6 Ko par clip.
 * - Incrémental : un clip déjà généré avec le même texte n'est pas refait.
 * - Packs par niveau : src/data/audio/<NIVEAU>.json liste les fichiers et leur
 *   taille, pour le téléchargement « hors ligne » depuis l'app.
 *
 * Installation (une fois) :
 *   py -3.13 -m venv tools/piper/.venv
 *   tools/piper/.venv/Scripts/python -m pip install piper-tts
 *   tools/piper/.venv/Scripts/python -m piper.download_voices en_US-lessac-medium --download-dir tools/piper/voices
 * Usage : npm run audio
 */
import { Mp3Encoder } from '@breezystack/lamejs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LEVELS } from '../src/content/schemas.ts';
import { collectClips, type Clip } from './lib/audio-clips.ts';
import { DATA_DIR, loadAllContent, ROOT } from './lib/load.ts';

const PUBLIC = path.join(ROOT, 'public');
const AUDIO_DIR = path.join(PUBLIC, 'audio', 'en_US');
/** Texte de chaque clip généré (pour ne refaire que les clips modifiés). */
const TEXTS = path.join(DATA_DIR, 'audio', 'texts.json');
/** Numéro de révision des clips refaits (lu par src/lib/audio.ts). */
const REVISIONS = path.join(DATA_DIR, 'audio', 'revisions.json');
const PYTHON = path.join(ROOT, 'tools', 'piper', '.venv', 'Scripts', 'python.exe');
const VOICE = path.join(ROOT, 'tools', 'piper', 'voices', 'en_US-lessac-medium.onnx');
const KBPS = 32;

/** WAV PCM 16 bits mono → MP3. */
function wavToMp3(wav: Buffer): Buffer {
  if (wav.toString('ascii', 0, 4) !== 'RIFF') throw new Error('WAV invalide');
  const channels = wav.readUInt16LE(22);
  const sampleRate = wav.readUInt32LE(24);
  if (channels !== 1 || wav.readUInt16LE(34) !== 16) throw new Error('WAV 16 bits mono attendu');
  let offset = 12;
  while (offset < wav.length && wav.toString('ascii', offset, offset + 4) !== 'data')
    offset += 8 + wav.readUInt32LE(offset + 4);
  const size = wav.readUInt32LE(offset + 4);
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + offset + 8, size / 2);
  const enc = new Mp3Encoder(1, sampleRate, KBPS);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += 1152)
    parts.push(enc.encodeBuffer(pcm.subarray(i, i + 1152)));
  parts.push(enc.flush());
  return Buffer.concat(parts.map((p) => Buffer.from(p)));
}

function runPiper(jobs: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(PYTHON, [path.join(ROOT, 'scripts', 'piper_batch.py'), VOICE, jobs], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    p.stdout.on('data', (d: Buffer) => process.stdout.write(`  piper ${d.toString().trim()}\n`));
    p.on('error', reject);
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Piper : code ${code}`))));
  });
}

async function main() {
  if (!existsSync(PYTHON) || !existsSync(VOICE))
    throw new Error(
      'Piper non installé : voir les instructions en tête de scripts/generate-audio.ts',
    );

  const clips = collectClips(await loadAllContent());
  await mkdir(AUDIO_DIR, { recursive: true });
  await mkdir(path.dirname(TEXTS), { recursive: true });
  const previous: Record<string, string> = existsSync(TEXTS)
    ? JSON.parse(await readFile(TEXTS, 'utf8'))
    : {};
  const todo = clips.filter(
    (c) => previous[c.id] !== c.text || !existsSync(path.join(PUBLIC, c.file)),
  );
  // Un clip refait garde son nom de fichier : son numéro de révision change l'URL
  // côté app, pour que le téléphone ne rejoue pas l'ancienne version en cache.
  const revisions: Record<string, number> = existsSync(REVISIONS)
    ? JSON.parse(await readFile(REVISIONS, 'utf8'))
    : {};
  for (const c of todo)
    if (previous[c.id] !== undefined && previous[c.id] !== c.text)
      revisions[c.file] = (revisions[c.file] ?? 1) + 1;
  const live = new Set(clips.map((c) => c.file));
  for (const f of Object.keys(revisions)) if (!live.has(f)) delete revisions[f];
  console.log(`${clips.length} clips, ${todo.length} à générer`);

  if (todo.length) {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'fluentflash-audio-'));
    const wavOf = (c: Clip) => path.join(tmp, `${c.id.replace('#', '_')}.wav`);
    const jobs = path.join(tmp, 'jobs.jsonl');
    await writeFile(
      jobs,
      todo.map((c) => JSON.stringify({ wav: wavOf(c), text: c.text })).join('\n'),
    );
    await runPiper(jobs);
    for (const c of todo) {
      await writeFile(path.join(PUBLIC, c.file), wavToMp3(await readFile(wavOf(c))));
    }
    await rm(tmp, { recursive: true, force: true });
  }

  // Supprime les clips qui n'existent plus dans le contenu.
  const wanted = new Set(clips.map((c) => path.basename(c.file)));
  for (const f of await readdir(AUDIO_DIR))
    if (f.endsWith('.mp3') && !wanted.has(f)) await rm(path.join(AUDIO_DIR, f));

  await writeFile(
    TEXTS,
    JSON.stringify(Object.fromEntries(clips.map((c) => [c.id, c.text])), null, 1) + '\n',
  );
  const sorted = Object.fromEntries(Object.entries(revisions).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(REVISIONS, JSON.stringify(sorted, null, 1) + '\n');

  // Packs par niveau (liste des fichiers + taille) pour le téléchargement hors ligne.
  await mkdir(path.join(DATA_DIR, 'audio'), { recursive: true });
  for (const level of LEVELS) {
    const mine = clips.filter((c) => c.level === level);
    if (!mine.length) continue;
    const files = await Promise.all(
      mine.map(async (c) => ({
        file: c.file,
        bytes: (await stat(path.join(PUBLIC, c.file))).size,
      })),
    );
    const bytes = files.reduce((n, f) => n + f.bytes, 0);
    await writeFile(
      path.join(DATA_DIR, 'audio', `${level}.json`),
      JSON.stringify({ level, bytes, files: files.map((f) => f.file) }) + '\n',
    );
    console.log(`${level} : ${files.length} clips, ${(bytes / 1e6).toFixed(1)} Mo`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
