import axios from 'axios';
import fs from 'fs-extra';
import path from 'path';
import { logger } from '../logger';

export class DownloaderService {
    constructor(private tempDir: string = 'temp') {
        fs.ensureDirSync(this.tempDir);
    }

    async downloadFile(url: string, filename?: string): Promise<string> {
        try {
            if (!filename) {
                filename = path.basename(new URL(url).pathname) || `download-${Date.now()}`;
            }

            const destPath = path.join(this.tempDir, filename);
            logger.info(`Downloading file from ${url} to ${destPath}`);

            const response = await axios({
                method: 'GET',
                url: url,
                responseType: 'stream',
            });

            const writer = fs.createWriteStream(destPath);

            return new Promise((resolve, reject) => {
                response.data.pipe(writer);
                let error: Error | null = null;
                writer.on('error', (err) => {
                    error = err;
                    writer.close();
                    reject(err);
                });
                writer.on('close', () => {
                    if (!error) {
                        logger.info(`Download completed: ${destPath}`);
                        resolve(destPath);
                    }
                });
            });
        } catch (error) {
            if (error instanceof Error) {
                logger.error(`Download failed: ${error.message}`);
            } else {
                logger.error(`Download failed: ${String(error)}`);
            }
            throw error;
        }
    }

    async cleanupFile(filePath: string): Promise<void> {
        try {
            if (await fs.pathExists(filePath)) {
                await fs.remove(filePath);
                logger.info(`Cleaned up file: ${filePath}`);
            }
        } catch (error) {
            logger.error(`Failed to cleanup file ${filePath}: ${error}`);
        }
    }
}
