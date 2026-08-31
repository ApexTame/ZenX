import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zip } from 'fflate';

export type PackageTarget = 'chrome' | 'firefox';
export type PackageSelection = PackageTarget | 'all';

const sourcePaths = [
  'src',
  'scripts',
  'public',
  'package.json',
  'package-lock.json',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'manifest.ts',
  'README.md',
];

function normalizeTarget(value: string | undefined): PackageSelection | null {
  const target = value?.replace(/^--/u, '').toLocaleLowerCase();
  if (target === 'all') return 'all';
  if (target === 'firefox') return 'firefox';
  if (target === 'chrome' || target === 'chromium') return 'chrome';
  return null;
}

export function getPackageTarget(args: string[]): PackageSelection {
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

export function getSourcePackageOutputPath(projectDirectory: string): string {
  return resolve(projectDirectory, 'release', 'ZenX-source.zip');
}

function runNodeTool(path: string, args: string[]): void {
  const result = spawnSync(process.execPath, [path, ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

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

function buildExtension(projectDirectory: string, target: PackageTarget): string {
  const mode = target === 'firefox' ? 'firefox' : 'chrome';
  const outputName = target === 'firefox' ? 'firefox-mv3' : 'chrome-mv3';
  runNodeTool(resolve(projectDirectory, 'node_modules', 'vite', 'bin', 'vite.js'), ['build', '--mode', mode]);
  return resolve(projectDirectory, 'dist', outputName);
}

function typecheck(projectDirectory: string): void {
  runNodeTool(resolve(projectDirectory, 'node_modules', 'typescript', 'bin', 'tsc'), ['-b']);
}

async function createExtensionPackage(projectDirectory: string, target: PackageTarget): Promise<string> {
  const sourceDirectory = buildExtension(projectDirectory, target);
  const outputPath = getPackageOutputPath(projectDirectory, target);
  await createZip(sourceDirectory, ['.'], outputPath);
  return outputPath;
}

export async function packageExtension(target: PackageTarget): Promise<string> {
  const projectDirectory = fileURLToPath(new URL('..', import.meta.url));
  typecheck(projectDirectory);
  return createExtensionPackage(projectDirectory, target);
}

export async function packageAll(): Promise<string[]> {
  const projectDirectory = fileURLToPath(new URL('..', import.meta.url));
  typecheck(projectDirectory);

  const outputPaths = [
    await createExtensionPackage(projectDirectory, 'chrome'),
    await createExtensionPackage(projectDirectory, 'firefox'),
  ];
  const sourceOutputPath = getSourcePackageOutputPath(projectDirectory);
  await createZip(projectDirectory, sourcePaths, sourceOutputPath);
  return [...outputPaths, sourceOutputPath];
}

async function main(): Promise<void> {
  const target = getPackageTarget(process.argv.slice(2));
  if (target === 'all') {
    const outputPaths = await packageAll();
    process.stdout.write(`Created ${outputPaths.map((path) => basename(path)).join(', ')}\n`);
    return;
  }

  const outputPath = await packageExtension(target);
  process.stdout.write(`Created ${basename(outputPath)}\n`);
}

const entryPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryPath) void main();
