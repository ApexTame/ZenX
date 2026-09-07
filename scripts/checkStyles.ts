import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'sass';

const stylesRoot = fileURLToPath(new URL('../src/assets/Scss/', import.meta.url));
let checked = 0;

for (const entry of readdirSync(stylesRoot, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.scss')) continue;
  const file = path.join(entry.parentPath, entry.name);
  const { css } = compile(file);
  if (/-?\d*\.?\d+(?:rem|em)\b/u.test(css)) {
    throw new Error(`${path.relative(stylesRoot, file)} uses rem/em lengths. Use pixels instead.`);
  }
  checked += 1;
}

process.stdout.write(`Compiled ${checked} stylesheets and checked pixel lengths.\n`);
