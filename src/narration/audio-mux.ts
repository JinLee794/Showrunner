import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runFfmpeg } from '../ffmpeg.js';

const mp3Options = ['-c:a', 'libmp3lame', '-b:a', '48k'];

/**
 * Generate a silent MP3 of the given duration in ms.
 * Used to pad gaps when a scene's video duration exceeds its narration length.
 */
export function generateSilence(outputPath: string, durationMs: number): Promise<void> {
  const seconds = Math.max(0.01, durationMs / 1000);
  return runFfmpeg('silence generation', [
    '-f', 'lavfi', '-t', seconds.toFixed(3), '-i', 'anullsrc=r=24000:cl=mono',
    ...mp3Options,
  ], outputPath);
}

/**
 * Concatenate a list of MP3 files end-to-end into a single MP3
 * using the ffmpeg concat demuxer.
 */
export async function concatAudio(
  inputs: string[],
  outputPath: string,
  workDir: string,
): Promise<void> {
  if (inputs.length === 0) {
    throw new Error('concatAudio requires at least one input');
  }
  const listPath = join(workDir, 'concat-list.txt');
  const listContent = inputs
    .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
    .join('\n');
  await writeFile(listPath, listContent, 'utf-8');

  return runFfmpeg('audio concat', [
    '-f', 'concat', '-safe', '0', '-i', listPath,
    ...mp3Options,
  ], outputPath);
}

/**
 * Mux a pre-encoded video with an audio track into a new MP4.
 * Stream-copies the video and encodes audio to AAC.
 */
export function muxAudio(
  videoPath: string,
  audioPath: string,
  outputPath: string,
): Promise<void> {
  return runFfmpeg('audio mux', [
    '-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
  ], outputPath);
}
