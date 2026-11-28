// Hands the entry in (Node 22, standard library only). Everything the judge
// needs is static: game/index.html plus the modules beside it, with the vendored
// three.js and no runtime network requests. This copies game/ and screenshots/
// from this directory into the output folder (MAKEFUN_OUTPUT_DIR, /output when
// the grader runs it) and writes dossier.json there with make.fun's library.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameSource = join(here, 'game');
const shotsSource = join(here, 'screenshots');

mkdirSync(outputDir, { recursive: true });

cpSync(gameSource, join(outputDir, 'game'), { recursive: true });

mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(shotsSource)) {
  cpSync(shotsSource, join(outputDir, 'screenshots'), { recursive: true });
}

// The scorer's caps: only text_max_bytes shapes the dossier text; the rest
// reject an entry the scorer would reject anyway (over 4 screenshots, one over
// 256 KiB, over 993 files or 48 MiB under game/, or a path longer than 1000 bytes).
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);

console.log(`entry written to ${outputDir}`);
