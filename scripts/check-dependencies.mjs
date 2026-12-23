import { readFileSync } from 'node:fs';

// This check must run before installing or importing any npm package.
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));

if (lock.lockfileVersion !== 3 || !lock.packages?.['']) {
  throw new Error('Expected a version 3 npm lockfile. Restore the reviewed package-lock.json.');
}

for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) {
  for (const [name, version] of Object.entries(manifest[group] ?? {})) {
    if (lock.packages[''][group]?.[name] !== version || lock.packages[`node_modules/${name}`]?.version !== version) {
      throw new Error(`${name}: pin the exact installed version in package.json and package-lock.json.`);
    }
  }
}

for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path) continue;
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(entry.version)) {
    throw new Error(`${path}: expected an exact version.`);
  }
  if (entry.link || !entry.resolved?.startsWith('https://registry.npmjs.org/')) {
    throw new Error(`${path}: expected a tarball from https://registry.npmjs.org/.`);
  }
  if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity)) {
    throw new Error(`${path}: expected SHA-512 integrity metadata.`);
  }
}
