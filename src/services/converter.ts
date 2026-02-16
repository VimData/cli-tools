import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs-extra';
import { logger } from '../logger';

export class ConverterService {
    async convertM4aToWav(inputPath: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const ext = path.extname(inputPath).toLowerCase();
            if (ext !== '.m4a') {
                logger.info(`File ${inputPath} is not an m4a file, skipping conversion.`);
                return resolve(inputPath);
            }

            const outputPath = inputPath.replace(ext, '.wav');
            logger.info(`Converting ${inputPath} to ${outputPath}...`);

            ffmpeg(inputPath)
                .toFormat('wav')
                .on('error', (err) => {
                    logger.error(`An error occurred during conversion: ${err.message}`);
                    reject(err);
                })
                .on('end', () => {
                    logger.info(`Processing finished! Created ${outputPath}`);
                    resolve(outputPath);
                })
                .save(outputPath);
        });
    }
}
