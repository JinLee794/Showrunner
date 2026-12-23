import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = process.env.RUNNER_TEMP || tmpdir();
const clientInfo = { name: 'startup-test', version: '1' };

it.each([
  ['pin the exact', (pkg, lock) => { pkg.dependencies.zod = lock.packages[''].dependencies.zod = '^3.0.0'; }],
  ['registry.npmjs.org', (_, lock) => { lock.packages['node_modules/d3-array'].resolved = 'https://example.invalid/d3-array.tgz'; }],
  ['SHA-512', (_, lock) => { delete lock.packages['node_modules/d3-array'].integrity; }],
])('rejects an untrusted install before npm runs: %s', (message, change) => {
  const home = mkdtempSync(join(scratch, 'showrunner policy-'));
  try {
    mkdirSync(join(home, 'scripts'));
    for (const script of ['start-mcp.mjs', 'check-dependencies.mjs']) {
      copyFileSync(join(root, 'scripts', script), join(home, 'scripts', script));
    }
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
    change(pkg, lock);
    writeFileSync(join(home, 'package.json'), JSON.stringify(pkg));
    writeFileSync(join(home, 'package-lock.json'), JSON.stringify(lock));
    const result = spawnSync(process.execPath, ['scripts/start-mcp.mjs', '--setup'], {
      cwd: home, encoding: 'utf8', env: { HOME: home, USERPROFILE: home, npm_config_offline: 'true' },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(existsSync(join(home, '.cache', 'showrunner'))).toBe(false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it('recovers from failed setup and starts the plugin cold and warm without browser downloads', async () => {
  const home = mkdtempSync(join(scratch, 'showrunner user-'));
  const { command, args } = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8')).mcpServers.showrunner;
  const launcher = args.map(arg => arg.replace('${PLUGIN_ROOT}', root));
  // Windows runners set NPM_CONFIG_CACHE. Node passes only the first spelling
  // of a case-insensitive key to a Windows child, so remove all aliases first.
  const inherited = Object.entries(process.env);
  const cache = inherited.find(([key]) => key.toLowerCase() === 'npm_config_cache')?.[1];
  const env = {
    ...Object.fromEntries(inherited.filter(([key]) => !/^npm_config_(cache|offline)$/i.test(key))),
    ...(cache && { npm_config_cache: cache }),
    HOME: home, USERPROFILE: home, TRANSPORT: 'http',
    PLAYWRIGHT_BROWSERS_PATH: join(home, 'browsers'), npm_config_offline: 'true',
  };
  const emptyCache = { ...env, npm_config_cache: join(home, 'empty') };
  try {
    const failed = spawnSync(command, [...launcher, '--setup'], { cwd: home, env: emptyCache, encoding: 'utf8' });
    expect(failed.status, failed.stderr).toBe(1);
    expect(failed.stderr).toContain('ENOTCACHED');
    expect(failed.stderr).toContain('--setup');
    expect(failed.stdout).toBe('');

    // npm ci populated the test runner's cache. A warm launch must not even need that.
    for (const environment of [env, emptyCache]) {
      const client = new Client(clientInfo);
      const errors = [];
      client.onerror = error => errors.push(error.message);
      try {
        await client.connect(new StdioClientTransport({ command, args: launcher, cwd: scratch, env: environment }));
        const { tools } = await client.listTools();
        expect(tools.map(tool => tool.name)).toContain('render_video');
        expect(tools.find(tool => tool.name === 'render_scene')?.inputSchema.properties.assets)
          .toMatchObject({ type: 'object', additionalProperties: { type: 'string' } });
        const outputPath = join(home, 'preview.html');
        const result = await client.callTool({
          name: 'preview_storyboard',
          arguments: {
            storyboard: { title: 'Test', scenes: [{ type: 'title-card', data: { title: 'Hello' }, duration: 2 }] },
            outputPath,
          },
        });
        expect(result.isError).not.toBe(true);
        expect(readFileSync(outputPath, 'utf8')).toContain('Hello');
        expect(errors).toEqual([]);
        expect(existsSync(env.PLAYWRIGHT_BROWSERS_PATH)).toBe(false);
      } finally {
        await client.close();
      }
    }
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}, 90_000);

it('initializes independent HTTP clients and accepts a reconnect after deletion', async () => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, TRANSPORT: 'http', PORT: String(port) },
  });
  const url = new URL(`http://127.0.0.1:${port}/mcp`);
  const clients = [];
  async function connect() {
    const client = new Client(clientInfo);
    clients.push(client);
    const transport = new StreamableHTTPClientTransport(url);
    await client.connect(transport);
    return transport;
  }
  try {
    const [log] = await once(server.stderr, 'data');
    expect(log.toString()).toContain('HTTP transport');
    const first = await connect();
    const second = await connect();
    expect(first.sessionId).not.toBe(second.sessionId);
    await first.terminateSession();
    expect((await clients[1].listTools()).tools.length).toBeGreaterThan(0);
    await connect();
  } finally {
    await Promise.all(clients.map(client => client.close()));
    server.kill();
  }
}, 15_000);
