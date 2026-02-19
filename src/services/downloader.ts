import axios from 'axios';
import fs from 'fs-extra';
import path from 'path';
import { logger } from '../logger';
import { Storage } from '@google-cloud/storage';

export class DownloaderService {
    private storage: Storage;

    constructor(private tempDir: string = 'temp') {
        fs.ensureDirSync(this.tempDir);
        this.storage = new Storage();
    }

    async downloadFile(url: string, filename?: string): Promise<string> {
        try {
            if (!filename) {
                // Determine filename from URL or fallback
                filename = path.basename(new URL(url).pathname) || `download-${Date.now()}`;
            }

            const destPath = path.join(this.tempDir, filename);
            // logger.info(`Processing input: ${url}`); // Too verbose, specific method logs are enough

            if (url.startsWith('gs://')) {
                return this.downloadFromGCS(url, destPath);
            } else if (url.startsWith('file://')) {
                return this.downloadFromLocal(url, destPath);
            } else {
                return this.downloadFromHttp(url, destPath);
            }
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            logger.error(`Download failed for ${url}: ${msg}`);
            throw error;
        }
    }

    private async downloadFromLocal(url: string, destPath: string): Promise<string> {
        const { fileURLToPath } = await import('url');
        const srcPath = fileURLToPath(url);

        logger.info(`Copying local file: ${srcPath} -> ${destPath}`);

        if (!await fs.pathExists(srcPath)) {
            throw new Error(`Local file not found: ${srcPath}`);
        }

        await fs.copy(srcPath, destPath);
        return destPath;
    }

    private async downloadFromGCS(url: string, destPath: string): Promise<string> {
        const urlObj = new URL(url);
        const bucketName = urlObj.hostname;
        const filePath = urlObj.pathname.slice(1);

        logger.info(`Downloading GCS object: gs://${bucketName}/${filePath}`);

        await this.storage.bucket(bucketName).file(filePath).download({ destination: destPath });
        return destPath;
    }

    private async downloadFromHttp(url: string, destPath: string): Promise<string> {
        const { pipeline } = await import('stream/promises');

        logger.info(`Downloading over HTTP: ${url}`);

        const response = await axios({
            method: 'GET',
            url: url,
            responseType: 'stream',
        });

        const writer = fs.createWriteStream(destPath);
        await pipeline(response.data, writer);
        return destPath;
    }

    async cleanupFile(filePath: string): Promise<void> {
        // Silently ignore cleanup errors to avoid confusing users at end of valid run
        try {
            if (await fs.pathExists(filePath)) {
                await fs.remove(filePath);
                logger.debug(`Cleaned up temporary file: ${filePath}`);
            }
        } catch (error) {
            logger.warn(`Failed to cleanup file ${filePath}: ${error instanceof Error ? error.message : error}`);
        }
    }
}
