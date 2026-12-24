import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { zip } from 'fflate';

import { getOutDir, r } from '../vite.utils.ts';

const sourcePaths = [
  'src',
  'scripts',
  'public',
  'package.json',
  'package-lock.json',
  'eslint.config.js',
  '.prettierrc.json',
  'vite.config.mts',
  'vite.config.background.mts',
  'vite.config.content.mts',
  'vite.config.devloader.mts',
  'vite.utils.ts',
  'manifest.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'README.md',
  'LICENSE',
  'Changelog.md',
];

async function createZip(baseDirectory: string, paths: string[], outputPath: string): Promise<void> {
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  await rm(outputPath, { force: true });

  const files: Record<string, Uint8Array> = {};
  const directories: string[] = [];

  for (const sourcePath of paths) {
    const path = resolve(baseDirectory, sourcePath);
    const source = await stat(path);
    if (source.isDirectory()) directories.push(path);
    else if (source.isFile()) files[relative(baseDirectory, path).split(sep).join('/')] = await readFile(path);
  }

  while (directories.length) {
    const directory = directories.pop();
    if (!directory) continue;

    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) directories.push(path);
      else if (entry.isFile()) files[relative(baseDirectory, path).split(sep).join('/')] = await readFile(path);
    }
  }

  const archive = await new Promise<Uint8Array>((resolveArchive, rejectArchive) => {
    zip(files, { level: 9 }, (error, data) => {
      if (error) rejectArchive(error);
      else resolveArchive(data);
    });
  });
  await writeFile(outputPath, archive);
}

for (const target of ['chromium', 'firefox'] as const) {
  const directory = r(getOutDir(target, false));
  const name = `ZenX-${basename(directory)}.zip`;
  await createZip(directory, ['.'], r('release', name));
  process.stdout.write(`Created ${name}\n`);
}

await createZip(r(), sourcePaths, r('release', 'ZenX-source.zip'));
process.stdout.write('Created ZenX-source.zip\n');
