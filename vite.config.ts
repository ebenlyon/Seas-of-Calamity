import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { entries } from './scripts/patch.mjs';

const version = entries()[0].version;
// Changes whenever the rules do. A saved game is replayed from its choices, so it may not survive that.
const engine = createHash('sha256').update(readdirSync('src/engine').sort().map(f => readFileSync(`src/engine/${f}`, 'utf8').replace(/\r/g, '')).join('\n')).digest('hex').slice(0, 12);

// The build is one self-contained index.html, so it can be opened from disk,
// hosted anywhere, or served by GitHub Pages.
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version), __ENGINE__: JSON.stringify(engine) },
  plugins: [viteSingleFile()],
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 4000 },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
