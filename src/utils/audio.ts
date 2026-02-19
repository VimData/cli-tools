import ffmpeg from 'fluent-ffmpeg';
import { logger } from '../logger';

export const getAudioDurationInSeconds = async (filePath: string): Promise<number> => {
    const { promisify } = await import('util');
    const ffprobe = promisify(ffmpeg.ffprobe);

    try {
        const metadata = await ffprobe(filePath) as ffmpeg.FfprobeData;
        const duration = metadata.format.duration;
        if (typeof duration === 'number') {
            return duration;
        } else {
            throw new Error('Could not determine audio duration.');
        }
    } catch (err: any) {
        logger.error(`Error probing file duration: ${err.message}`);
        throw err;
    }
};
