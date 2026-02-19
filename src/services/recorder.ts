
import { spawn } from 'child_process';
import path from 'path';
import { logger } from '../logger';

export class RecorderService {
    async recordAudio(outputPath: string, durationSeconds: number): Promise<string> {
        const absolutePath = path.resolve(outputPath);
        logger.info(`Recording ${durationSeconds}s of audio to ${absolutePath}...`);

        const { once } = await import('events');

        const ffmpeg = spawn('ffmpeg', [
            '-y', // Overwrite
            '-f', 'avfoundation',
            '-i', ':0', // Default audio device
            '-t', durationSeconds.toString(),
            '-acodec', 'aac',
            '-b:a', '128k',
            absolutePath
        ]);

        ffmpeg.stderr.on('data', (data) => {
            // ffmpeg writes stats to stderr, helpful for debugging but noisy
            // logger.debug(data.toString());
        });

        try {
            const [code] = await once(ffmpeg, 'close');
            if (code === 0) {
                logger.info('Recording complete.');
                return absolutePath;
            } else {
                throw new Error(`ffmpeg exited with code ${code}`);
            }
        } catch (err) {
            throw err;
        }
    }
}
