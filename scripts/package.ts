import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zip } from 'fflate';

export type PackageTarget = 'chrome' | 'firefox';

function normalizeTarget(value: string | undefined): PackageTarget | null {
  const target = value?.replace(/^--/u, '').toLocaleLowerCase();
  if (target === 'firefox') return 'firefox';
  if (target === 'chrome' || target === 'chromium') return 'chrome';
  return null;
}

export function getPackageTarget(args: string[]): PackageTarget {
  for (const argument of args) {
    if (!argument) continue;

    const directTarget = normalizeTarget(argument);
    if (directTarget) return directTarget;
  }

  return 'chrome';
}

export function getPackageOutputPath(projectDirectory: string, target: PackageTarget): string {
  const outputName = target === 'firefox' ? 'firefox-mv3' : 'chrome-mv3';
  return resolve(projectDirectory, 'release', `ZenX-${outputName}.zip`);
}

function runNodeTool(path: string, args: string[]): void {
  const result = spawnSync(process.execPath, [path, ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

async function createZip(sourceDirectory: string, outputPath: string): Promise<void> {
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  await rm(outputPath, { force: true });

  const files: Record<string, Uint8Array> = {};
  const directories = [sourceDirectory];

  while (directories.length) {
    const directory = directories.pop();
    if (!directory) continue;

    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) directories.push(path);
      else if (entry.isFile()) files[relative(sourceDirectory, path).split(sep).join('/')] = await readFile(path);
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

export async function packageExtension(target: PackageTarget): Promise<string> {
  const projectDirectory = fileURLToPath(new URL('..', import.meta.url));
  const mode = target === 'firefox' ? 'firefox' : 'chromium';
  const outputName = target === 'firefox' ? 'firefox-mv3' : 'chrome-mv3';
  const sourceDirectory = resolve(projectDirectory, 'dist', outputName);
  const outputPath = getPackageOutputPath(projectDirectory, target);

  runNodeTool(resolve(projectDirectory, 'node_modules', 'typescript', 'bin', 'tsc'), ['-b']);
  runNodeTool(resolve(projectDirectory, 'node_modules', 'vite', 'bin', 'vite.js'), ['build', '--mode', mode]);
  await createZip(sourceDirectory, outputPath);
  return outputPath;
}

async function main(): Promise<void> {
  const target = getPackageTarget(process.argv.slice(2));
  const outputPath = await packageExtension(target);
  process.stdout.write(`Created ${basename(outputPath)}\n`);
}

const entryPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryPath) void main();
