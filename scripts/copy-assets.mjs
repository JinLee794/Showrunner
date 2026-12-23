import { cpSync, rmSync } from 'node:fs';

for (const directory of ['templates', 'themes']) {
  const destination = new URL(`../dist/${directory}`, import.meta.url);
  rmSync(destination, { recursive: true, force: true });
  cpSync(new URL(`../src/${directory}`, import.meta.url), destination, { recursive: true });
}
