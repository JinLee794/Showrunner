import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium, type Browser, type BrowserContext } from 'playwright';

export async function installChromium(): Promise<void> {
  const cli = join(dirname(createRequire(import.meta.url).resolve('playwright/package.json')), 'cli.js');
  console.error('[showrunner] Installing Playwright Chromium for rendering...');
  const installer = spawn(process.execPath, [cli, 'install', 'chromium', '--only-shell'], {
    stdio: ['ignore', 2, 2],
    windowsHide: true,
  });
  await new Promise<void>((resolve, reject) => {
    installer.once('error', reject);
    installer.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(
        `Chromium installation failed (${signal ?? `exit ${code}`}). Check download access and run: ` +
        `node "${cli}" install chromium --only-shell`,
      ));
    });
  });
}

/**
 * Manages a warm Playwright browser instance. Reuses a single browser
 * across renders and creates fresh contexts per render for isolation.
 */
export class BrowserPool {
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;

  async acquire(): Promise<BrowserContext> {
    const browser = await this.getBrowser();
    return browser.newContext();
  }

  async release(context: BrowserContext): Promise<void> {
    await context.close();
  }

  isReady(): boolean {
    return this.browser !== null && this.browser.isConnected();
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }
    // Prevent multiple concurrent launches
    if (this.launching) {
      return this.launching;
    }
    this.launching = this.launch();
    try {
      this.browser = await this.launching;
      return this.browser;
    } finally {
      this.launching = null;
    }
  }

  private async launch(): Promise<Browser> {
    const options = {
      args: [
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    };
    try {
      return await chromium.launch(options);
    } catch (error) {
      const skipDownload = /^(1|true|yes)$/i.test(process.env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD ?? '');
      if (skipDownload || !(error instanceof Error) || !error.message.includes("Executable doesn't exist at")) {
        throw error;
      }
      await installChromium();
      return chromium.launch(options);
    }
  }
}
