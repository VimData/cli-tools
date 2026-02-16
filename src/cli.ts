import { Command } from 'commander';
import { logger } from './logger';
import { DownloaderService } from './services/downloader';
import { ConverterService } from './services/converter';
import { SttClient } from './services/stt-client';
import { isValidUrl, isAudioFile, getFileExtension } from './utils/validators';
import path from 'path';
import fs from 'fs-extra';

const program = new Command();

program
    .name('chirp-cli')
    .description('CLI to transcribe audio files using Google Chirp3')
    .version('1.0.0')
    .requiredOption('-u, --url <url>', 'URL of the audio file to transcribe')
    .option('-p, --project <project>', 'Google Cloud Project ID')
    .option('-l, --location <location>', 'Google Cloud Location', 'us-central1')
    .action(async (options) => {
        const { url, project, location } = options;
        const downloader = new DownloaderService();
        const converter = new ConverterService();
        // Initialize STT Client with project if provided, else it will fallback to env or default
        const stt = new SttClient(project, location);

        let localFilePath: string | null = null;
        let convertedFilePath: string | null = null;

        try {
            logger.info(`Processing URL: ${url}`);

            if (!isValidUrl(url)) {
                throw new Error(`Invalid URL: ${url}`);
            }

            // 1. Download
            logger.info('Step 1: Downloading file...');
            localFilePath = await downloader.downloadFile(url);
            logger.info(`File downloaded to: ${localFilePath}`);

            // 2. Check Extension & Convert if needed
            if (!isAudioFile(localFilePath)) {
                logger.warn(`Warning: File extension ${getFileExtension(localFilePath)} might not be supported.`);
            }

            logger.info('Step 2: Checking/Converting audio...');
            convertedFilePath = await converter.convertM4aToWav(localFilePath);

            // 3. Transcribe
            logger.info('Step 3: Transcribing...');
            const transcription = await stt.transcribe(convertedFilePath);

            // 4. Output
            logger.info('Step 4: Outputting result');
            console.log(JSON.stringify({
                url: url,
                transcription: transcription.text,
                metadata: {
                    original_file: path.basename(localFilePath),
                    converted: localFilePath !== convertedFilePath
                }
            }, null, 2));

        } catch (error) {
            if (error instanceof Error) {
                logger.error(`Process failed: ${error.message}`);
                console.error(JSON.stringify({ error: error.message })); // Output error JSON for chaining
            }
            process.exit(1);
        } finally {
            // Cleanup
            if (localFilePath) await downloader.cleanupFile(localFilePath);
            if (convertedFilePath && convertedFilePath !== localFilePath) await downloader.cleanupFile(convertedFilePath);
        }
    });

export { program };
