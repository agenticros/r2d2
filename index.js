import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { synthesizeExcited, synthesizeRandom } from './lib/synth.js';

const MIN_GAP_MS = 300;
const MAX_GAP_MS = 2500;

let running = true;
let currentPlayer = null;
const tempFiles = new Set();
let pendingExcitement = 0;
let wakeSleep = null;
let stdinRaw = false;

function sleepInterruptible(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      wakeSleep = null;
      resolve();
    }, ms);
    wakeSleep = () => {
      clearTimeout(timer);
      wakeSleep = null;
      resolve();
    };
  });
}

function randomGapMs() {
  return MIN_GAP_MS + Math.random() * (MAX_GAP_MS - MIN_GAP_MS);
}

function stopCurrentPlayback() {
  if (currentPlayer && !currentPlayer.killed) {
    currentPlayer.kill('SIGTERM');
  }
}

function excite() {
  pendingExcitement += 1;
  process.stdout.write('!');
  stopCurrentPlayback();
  if (wakeSleep) wakeSleep();
}

async function playWav(wavPath) {
  return new Promise((resolve, reject) => {
    const player = spawn('afplay', [wavPath], { stdio: 'ignore' });
    currentPlayer = player;

    player.on('error', (err) => {
      currentPlayer = null;
      reject(err);
    });

    player.on('close', (code, signal) => {
      currentPlayer = null;
      if (!running || signal === 'SIGTERM' || signal === 'SIGINT') {
        resolve();
        return;
      }
      if (code === 0) resolve();
      else reject(new Error(`afplay exited with code ${code}`));
    });
  });
}

async function cleanupTemp(path) {
  tempFiles.delete(path);
  try {
    await unlink(path);
  } catch {
    // already gone
  }
}

function restoreStdin() {
  if (!stdinRaw || !process.stdin.isTTY) return;
  try {
    process.stdin.setRawMode(false);
  } catch {
    // ignore
  }
  process.stdin.pause();
  stdinRaw = false;
}

async function shutdown() {
  if (!running) return;
  running = false;
  restoreStdin();
  console.log('\nR2D2 offline.');

  if (wakeSleep) wakeSleep();
  stopCurrentPlayback();

  await Promise.all([...tempFiles].map(cleanupTemp));
  process.exit(0);
}

function watchKeys() {
  if (!process.stdin.isTTY) {
    console.log('(no TTY — key excitement disabled)');
    return;
  }

  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  stdinRaw = true;

  process.stdin.on('data', (key) => {
    // Ctrl+C
    if (key === '\u0003') {
      void shutdown();
      return;
    }
    excite();
  });
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});

async function playGesture(excited) {
  const { name, wav } = excited ? synthesizeExcited() : synthesizeRandom();
  const wavPath = join(tmpdir(), `r2d2-${randomUUID()}.wav`);
  tempFiles.add(wavPath);

  try {
    await writeFile(wavPath, wav);
    if (!running) return;
    process.stdout.write(excited ? `*${name}!* ` : `*${name}* `);
    await playWav(wavPath);
  } catch (err) {
    if (running) {
      console.error(`\nPlayback error: ${err.message}`);
    }
  } finally {
    await cleanupTemp(wavPath);
  }
}

async function main() {
  console.log('R2D2 online — press keys to excite, Ctrl+C to stop');
  watchKeys();

  while (running) {
    if (pendingExcitement > 0) {
      pendingExcitement -= 1;
      await playGesture(true);
      // More keys during playback → fire again with no delay.
      if (pendingExcitement > 0) continue;
    } else {
      await playGesture(false);
      // Key during idle playback → skip the delay and react now.
      if (pendingExcitement > 0) continue;
    }

    if (!running) break;
    await sleepInterruptible(randomGapMs());
  }
}

main().catch((err) => {
  restoreStdin();
  console.error(err);
  process.exit(1);
});
