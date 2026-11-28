// Flipfall Isles — the hand-in program for this make-minecraft-01 entry.
//
// The game itself is nothing but static files under game/ (index.html plus ES modules, three.js
// vendored as a minified build), so handing it in means: put those files where the grader reads
// them, put the screenshots next to them, and write dossier.json describing the tree.
//
//   game/         -> <out>/game/
//   screenshots/  -> <out>/screenshots/
//   dossier.json  <- buildDossier(<out>, CAPS)
//
// <out> is /output inside the grader's container, or MAKEFUN_OUTPUT_DIR when someone runs this
// on their own machine:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** The directory holding main.ts, i.e. the entry root. */
const entryRoot = dirname(fileURLToPath(import.meta.url));

/** Where the grader collects files: /output, or a local stand-in while developing. */
const outputRoot = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

/**
 * The scorer's limits. BuildDossier refuses anything past these, so an entry that builds here
 * also fits the gate: dossier text at 160 KiB, at most 4 screenshots of 256 KiB each, and the
 * game tree inside its file, byte and path-length ceilings.
 */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

/** Copy a directory from the entry into <out>/, replacing whatever was handed in before. */
function handIn(name: string, required: boolean): void {
  const from = join(entryRoot, name);
  const to = join(outputRoot, name);
  if (!existsSync(from)) {
    if (required) throw new Error(`main.ts: nothing to hand in, ${from} does not exist`);
    console.warn(`main.ts: ${name}/ is missing, handing in without it`);
    return;
  }
  mkdirSync(to, { recursive: true });
  for (const child of readdirSync(from)) {
    cpSync(join(from, child), join(to, child), { recursive: true, force: true });
  }
  const count = countFiles(to);
  console.log(`main.ts: handed in ${name}/ (${count} file${count === 1 ? '' : 's'})`);
}

/** Every regular file below dir, for the line above. */
function countFiles(dir: string): number {
  let n = 0;
  for (const child of readdirSync(dir)) {
    const full = join(dir, child);
    if (statSync(full).isDirectory()) n += countFiles(full);
    else n += 1;
  }
  return n;
}

mkdirSync(outputRoot, { recursive: true });
handIn('game', true);
handIn('screenshots', false);

const dossier = buildDossier(outputRoot, CAPS);
writeFileSync(join(outputRoot, 'dossier.json'), dossier);
console.log(`main.ts: wrote ${join(outputRoot, 'dossier.json')} (${dossier.byteLength} bytes)`);
