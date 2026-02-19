import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs-extra';
import { logger } from '../logger';

export class ConverterService {
    async convertToCompliantWav(inputPath: string): Promise<string> {
        // We now enforce conversion for checks, or at least force parameters.
        // To avoid re-converting perfect files, we could use ffprobe, but for robustness
        // against header issues, re-encoding to 16k mono is safer.
        // We will output to a new file ending in _16k.wav

        const parsed = path.parse(inputPath);
        const outputPath = path.join(parsed.dir, `${parsed.name}_16k.wav`);

        logger.info(`Standardizing audio: ${inputPath} -> ${outputPath} (16kHz Mono WAV, 16-bit PCM)`);

        return new Promise<string>((resolve, reject) => {
            ffmpeg(inputPath)
                .toFormat('wav')
                .audioChannels(1) // Force Mono
                .audioFrequency(16000) // Force 16kHz
                .audioCodec('pcm_s16le') // Force 16-bit signed PCM (LINEAR16) for Google Cloud STT
                .on('end', () => {
                    logger.info(`Audio standardized! Created ${outputPath}`);
                    resolve(outputPath);
                })
                .on('error', (err) => {
                    logger.error(`An error occurred during conversion: ${err.message}`);
                    reject(err);
                })
                .save(outputPath);
        });
    }
}
