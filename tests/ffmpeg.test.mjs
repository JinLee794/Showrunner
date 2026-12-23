import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { concatAudio, generateSilence, muxAudio } from '../src/narration/audio-mux.js';
import { encodeGif, encodeVideo } from '../src/renderer/encoder.js';

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
const hasFfmpeg = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' }).status === 0;
const hasFfprobe = spawnSync(ffprobe, ['-version'], { stdio: 'ignore' }).status === 0;
const dir = mkdtempSync(join(tmpdir(), "Showrunner's frames "));

function streams(file) {
  return JSON.parse(execFileSync(ffprobe, [
    '-v', 'error', '-show_streams', '-of', 'json', file,
  ], { encoding: 'utf8' })).streams;
}

afterEach(() => vi.unstubAllEnvs());
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('explains how to configure a missing executable instead of silently falling back', async () => {
  vi.stubEnv('FFMPEG_PATH', join(dir, 'missing executable'));
  await expect(generateSilence(join(dir, 'unused.mp3'), 100)).rejects.toThrow(/ffmpeg not found.*FFMPEG_PATH/);
});

it.skipIf(!hasFfmpeg)('reports the failed operation and ffmpeg diagnostics', async () => {
  await expect(muxAudio(join(dir, 'missing video.mp4'), join(dir, 'missing audio.mp3'), join(dir, 'unused.mp4')))
    .rejects.toThrow(/audio mux failed \(ffmpeg exit \d+\): [\s\S]*missing video\.mp4/);
});

it.skipIf(!hasFfmpeg || !hasFfprobe)('encodes frames and muxes concatenated narration padding', async () => {
  const frames = { frameDir: dir, framePattern: 'frame-%03d.png', fps: 24, width: 128, height: 72 };
  execFileSync(ffmpeg, [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x72:rate=24',
    '-frames:v', '12', '-threads', '1', '-start_number', '0', join(dir, frames.framePattern),
  ]);
  const video = join(dir, 'silent video.mp4');
  const gif = join(dir, 'preview.gif');
  await encodeVideo({ ...frames, quality: 'high', outputPath: video });
  await encodeGif({ ...frames, gifWidth: 64, speed: 2, maxColors: 64, outputPath: gif });
  const [preview] = streams(gif);
  expect(preview).toMatchObject({ codec_name: 'gif', width: 64, height: 36 });
  expect(Number(preview.duration)).toBeCloseTo(0.25, 1);

  const pad = join(dir, 'pad.mp3');
  const audio = join(dir, 'combined.mp3');
  const output = join(dir, 'with audio.mp4');
  await generateSilence(pad, 300);
  await concatAudio([pad, pad], audio, dir);
  await muxAudio(video, audio, output);
  expect(streams(output)).toMatchObject([
    { codec_name: 'h264', pix_fmt: 'yuv420p', width: 128, height: 72, nb_frames: '12' },
    { codec_name: 'aac', sample_rate: '24000', channels: 1 },
  ]);
}, 20_000);
