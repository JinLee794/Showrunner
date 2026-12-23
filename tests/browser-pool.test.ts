import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { BrowserPool } from '../src/renderer/browser-pool.js';

const { launch, spawn } = vi.hoisted(() => ({ launch: vi.fn(), spawn: vi.fn() }));
vi.mock('playwright', () => ({ chromium: { launch } }));
vi.mock('node:child_process', () => ({ spawn }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it('shares first-render setup, routes downloads away from stdout and retries a failed install', async () => {
  vi.stubEnv('PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD', '0');
  const missing = new Error("browserType.launch: Executable doesn't exist at /missing");
  launch.mockRejectedValueOnce(missing).mockRejectedValueOnce(missing)
    .mockResolvedValueOnce({ newContext: () => 'ready' });
  const exits = [1, 0];
  spawn.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit('exit', exits.shift()));
    return child;
  });
  const pool = new BrowserPool();
  await expect(pool.acquire()).rejects.toThrow('Chromium installation failed');
  await expect(Promise.all([pool.acquire(), pool.acquire()])).resolves.toEqual(['ready', 'ready']);
  expect(spawn).toHaveBeenCalledTimes(2);
  expect(spawn).toHaveBeenCalledWith(process.execPath, [
    expect.stringMatching(/playwright[/\\]cli\.js$/), 'install', 'chromium', '--only-shell',
  ], expect.objectContaining({ stdio: ['ignore', 2, 2] }));
});

it('does not download on unrelated launch errors or when downloads are disabled', async () => {
  const pool = new BrowserPool();
  vi.stubEnv('PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD', '0');
  launch.mockRejectedValueOnce(new Error('Missing system libraries'));
  await expect(pool.acquire()).rejects.toThrow('Missing system libraries');
  vi.stubEnv('PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD', '1');
  launch.mockRejectedValueOnce(new Error("Executable doesn't exist at /missing"));
  await expect(pool.acquire()).rejects.toThrow('Executable');
  expect(spawn).not.toHaveBeenCalled();
});
