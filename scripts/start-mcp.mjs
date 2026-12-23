import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = join(homedir(), '.cache', 'showrunner');
const nodeMajor = process.versions.node.split('.')[0];
const setupCommand = `node "${process.argv[1]}" --setup`;

function sourceFiles(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap(entry => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return entry.isFile() && /\.(ts|html|css)$/.test(file) ? [file] : [];
  });
}

// Only publish complete installs. Two clients may launch the same plugin simultaneously.
function prepare(parent, files, npmArgs) {
  const hash = createHash('sha256').update(`${process.platform}-${process.arch}-${nodeMajor}`);
  hash.update(JSON.stringify(npmArgs));
  const inputs = new Map();
  for (const file of files.sort()) {
    const contents = readFileSync(join(root, file));
    inputs.set(file, contents);
    hash.update(file).update('\0').update(contents).update('\0');
  }
  const target = join(parent, hash.digest('hex').slice(0, 20));
  if (existsSync(target)) return target;

  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(join(parent, 'setup-'));
  try {
    for (const [file, contents] of inputs) {
      const destination = join(staging, file);
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, contents);
    }
    const step = npmArgs[0] === 'ci' ? 'Installing locked dependencies' : 'Building the server';
    console.error(`[showrunner] ${step}...`);
    if (!process.argv[2]) console.error(`[showrunner] If startup times out, run: ${setupCommand}`);
    // npm is a .cmd shim on Windows. Only fixed commands, never user input, go to cmd.
    const windows = process.platform === 'win32';
    const command = windows ? 'cmd.exe' : 'npm';
    const args = windows ? ['/d', '/c', 'npm', ...npmArgs] : npmArgs;
    execFileSync(command, args, { cwd: staging, stdio: ['ignore', 2, 2], windowsHide: true });
    try {
      renameSync(staging, target);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code) || !existsSync(target)) {
        throw error;
      }
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return target;
}

function setup() {
  if (Number(nodeMajor) < 20) throw new Error(`Node.js 20+ required; found ${process.version}.`);
  const dependencies = prepare(cache, ['package.json', 'package-lock.json'], [
    'ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund',
  ]);
  // A source-only update can reuse the locked dependencies in the parent directory.
  return prepare(dependencies, [
    'package.json', 'tsconfig.json', 'scripts/copy-assets.mjs', ...sourceFiles('src'),
  ], ['run', 'build', '--ignore-scripts']);
}

try {
  await import('./check-dependencies.mjs');
  const app = setup();
  if (process.argv[2] === '--setup') {
    console.error(`Showrunner is ready: ${app}`);
  } else if (process.argv[2] === '--install-browser') {
    const { installChromium } = await import(pathToFileURL(join(app, 'dist/renderer/browser-pool.js')).href);
    await installChromium();
  } else {
    process.env.TRANSPORT = 'stdio';
    await import(pathToFileURL(join(app, 'dist', 'server.js')).href);
  }
} catch (error) {
  console.error(`[showrunner] ${error.message}`);
  if (process.argv[2] !== '--install-browser') {
    console.error(`Check Node.js, npm and registry access, then run: ${setupCommand}`);
  }
  process.exitCode = 1;
}
