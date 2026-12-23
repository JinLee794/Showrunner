import { spawn } from 'node:child_process';
import path from 'node:path';

export function runFfmpeg(operation: string, args: string[], outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Keep ffmpeg off MCP stdio and pass each argument literally, without a shell.
    const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      ...args, path.resolve(outputPath),
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });

    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-4096);
    });
    child.once('error', (error: NodeJS.ErrnoException) => {
      const message = error.code === 'ENOENT'
        ? 'ffmpeg not found. Install ffmpeg on PATH or set FFMPEG_PATH to its executable.'
        : error.message;
      reject(new Error(`${operation} failed: ${message}`, { cause: error }));
    });
    child.once('close', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      const reason = signal ? `signal ${signal}` : `exit ${code}`;
      reject(new Error(`${operation} failed (ffmpeg ${reason}): ${stderr.trim() || 'no diagnostics'}`));
    });
  });
}
