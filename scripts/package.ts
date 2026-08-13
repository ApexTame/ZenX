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

export function getPackageTarget(args: string[], environment: NodeJS.ProcessEnv = process.env): PackageTarget {
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument) continue;

    const directTarget = normalizeTarget(argument);
    if (directTarget) return directTarget;

    if (argument === '--mode') {
      const modeTarget = normalizeTarget(args[index + 1]);
      if (modeTarget) return modeTarget;
    }

    if (argument.startsWith('--mode=')) {
      const modeTarget = normalizeTarget(argument.slice('--mode='.length));
      if (modeTarget) return modeTarget;
    }
  }

  if (environment.npm_config_firefox === 'true') return 'firefox';
  if (environment.npm_config_chrome === 'true' || environment.npm_config_chromium === 'true') return 'chrome';
  return normalizeTarget(environment.npm_config_mode) ?? 'chrome';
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
  const outputPath = resolve(projectDirectory, 'dist', 'packages', `ZenX-${outputName}.zip`);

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
