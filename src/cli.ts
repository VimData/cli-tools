import { Command } from 'commander';
import { logger } from './logger';
import { DownloaderService } from './services/downloader';
import { ConverterService } from './services/converter';
import { SttClient } from './services/stt-client';
import { UploaderService } from './services/uploader';
import { isValidUrl } from './utils/validators';
import { getAudioDurationInSeconds } from './utils/audio';
import path from 'path';
import fs from 'fs-extra';
import ora from 'ora';
import chalk from 'chalk';
import figlet from 'figlet';
import inquirer from 'inquirer';

const program = new Command();

const showBanner = () => {
    console.error(
        chalk.cyan(
            figlet.textSync('Chirp CLI', { horizontalLayout: 'full' })
        )
    );
    console.error(chalk.dim('  Powered by Google Cloud Speech-to-Text (Chirp)\n'));
};

const processTranscription = async (url: string, project: string | undefined, location: string, model: string, enableTimestamps: boolean, enableDiarization: boolean, bucket: string | undefined) => {
    const downloader = new DownloaderService();
    const converter = new ConverterService();
    const stt = new SttClient(project, location);
    const uploader = new UploaderService(project);

    let localFilePath: string | null = null;
    let convertedFilePath: string | null = null;
    let finalAudioUri: string = url;

    const spinner = ora();

    try {
        // 1. Download/Check Input
        if (url.startsWith('gs://')) {
            spinner.info(`Input is GCS URI: ${url}`);
            convertedFilePath = url;
        } else {
            spinner.start(`Downloading/Verifying file from ${chalk.cyan(url)}...`);
            localFilePath = await downloader.downloadFile(url);
            spinner.succeed(`Downloaded/Verified: ${chalk.green(localFilePath)}`);

            // 2. Standardize Audio
            spinner.start('Standardizing audio (16kHz Mono)...');
            convertedFilePath = await converter.convertToCompliantWav(localFilePath);
            spinner.succeed(`Audio standardized: ${chalk.green(convertedFilePath)}`);
        }

        // 3. Check Duration
        let duration = 0;
        if (!url.startsWith('gs://')) {
            duration = await getAudioDurationInSeconds(convertedFilePath!);
            logger.info(`Audio Duration: ${duration}s`);
        } else {
            if (bucket) {
                logger.info('GCS Input + Bucket provided. Assuming Batch Mode.');
                duration = 9999;
            } else {
                logger.info('GCS Input with no bucket. Assuming Short Audio (Sync).');
                duration = 0;
            }
        }

        let transcription: any;

        if (duration > 59) {
            // SWITCH TO BATCH MODE
            spinner.info(chalk.yellow(`Audio is long (> 1 min). Switching to Batch API.`));

            if (!bucket) {
                throw new Error('Long audio requires a GCS bucket for staging. Please provide --bucket <name>.');
            }

            if (convertedFilePath!.startsWith('gs://')) {
                finalAudioUri = convertedFilePath!;
                spinner.info(`Using existing GCS URI: ${finalAudioUri}`);
            } else {
                spinner.start(`Uploading standardized audio to gs://${bucket}...`);
                finalAudioUri = await uploader.uploadFile(convertedFilePath!, bucket, `temp/${path.basename(convertedFilePath!)}`);
                spinner.succeed(`Uploaded to ${chalk.green(finalAudioUri)}`);
            }

            spinner.start(`Starting Batch Transcription with model '${model}' (this may take a while)...`);
            const batchResult = await stt.batchRecognize(finalAudioUri, bucket, {
                languageCode: 'en-US',
                model,
                enableTimestamps,
                enableDiarization
            });

            spinner.succeed('Batch Operation Completed!');
            spinner.start(`Fetching results from ${batchResult.outputUri}...`);

            // Fetch usage In-Memory
            const resultJson = await stt.readGcsJson(batchResult.outputUri);
            spinner.succeed('Results fetched successfully.');

            transcription = {
                text: resultJson.results?.map((r: any) => r.alternatives?.[0].transcript).join('\n') || '',
                words: undefined,
                raw: resultJson
            };

            if (enableTimestamps || enableDiarization) {
                const words: any[] = [];
                resultJson.results?.forEach((r: any) => {
                    const alt = r.alternatives?.[0];
                    if (alt?.words) {
                        alt.words.forEach((w: any) => {
                            words.push({
                                word: w.word,
                                start: w.startOffset,
                                end: w.endOffset,
                                speaker: w.speakerTag || undefined
                            });
                        });
                    }
                });
                if (words.length > 0) transcription.words = words;
            }

        } else {
            // SYNC MODE
            spinner.start(`Transcribing with model '${model}'...`);
            transcription = await stt.transcribe(convertedFilePath!, {
                languageCode: 'en-US',
                model,
                enableTimestamps,
                enableDiarization
            });
            spinner.succeed('Transcription completed!');
        }

        // 4. Output
        console.log(JSON.stringify({
            url: url,
            transcription: transcription.text,
            words: transcription.words,
            metadata: {
                original_file: localFilePath ? path.basename(localFilePath) : path.basename(url),
                converted: localFilePath !== convertedFilePath,
                duration: duration,
                model,
                settings: { timestamps: enableTimestamps, diarization: enableDiarization },
                mode: duration > 59 ? 'batch' : 'sync'
            }
        }, null, 2));

    } catch (error) {
        if (error instanceof Error) {
            spinner.fail(chalk.red(`Process failed: ${error.message}`));
            logger.error(`Process failed: ${error.message}`);
        }
        process.exit(1);
    } finally {
        if (localFilePath) await downloader.cleanupFile(localFilePath);
        if (convertedFilePath && !convertedFilePath.startsWith('gs://') && convertedFilePath !== localFilePath) {
            await downloader.cleanupFile(convertedFilePath);
        }
    }
};

program
    .name('chirp-cli')
    .description('CLI to transcribe audio files using Google Chirp3')
    .version('1.0.0');

// RECORD COMMAND
program
    .command('record')
    .description('Record audio, upload to GCS, and transcribe')
    .requiredOption('-b, --bucket <bucket>', 'GCS Bucket for staging')
    .option('-d, --duration <seconds>', 'Duration in seconds', '5')
    .option('-p, --project <project>', 'Google Cloud Project ID')
    .option('-l, --location <location>', 'Google Cloud Location', 'us-central1')
    .option('-m, --model <model>', 'Google Cloud STT Model', 'chirp')
    .action(async (options) => {
        const { bucket, duration, project, location, model } = options;
        const { RecorderService } = await import('./services/recorder');
        const recorder = new RecorderService();
        const uploader = new UploaderService(project);

        const spinner = ora();
        const tempFile = `recording_${Date.now()}.m4a`;

        let convertedPath: string | null = null;

        try {
            spinner.start(`Recording ${duration}s of audio...`);
            const recordedPath = await recorder.recordAudio(tempFile, parseInt(duration));
            spinner.succeed(`Recorded: ${recordedPath}`);

            // NEW: Explicit Conversion Step
            const { ConverterService } = await import('./services/converter');
            const converter = new ConverterService();
            spinner.start('Standardizing recorded audio (16kHz Mono WAV)...');
            convertedPath = await converter.convertToCompliantWav(recordedPath);
            spinner.succeed(`Audio standardized: ${convertedPath}`);

            const standardizedFile = path.basename(convertedPath);
            spinner.start(`Uploading to gs://${bucket}/${standardizedFile}...`);
            const gcsUri = await uploader.uploadFile(convertedPath, bucket, `recordings/${standardizedFile}`);
            spinner.succeed(`Uploaded: ${gcsUri}`);

            console.log(chalk.dim('--- Starting Transcription ---'));
            await processTranscription(gcsUri, project, location, model, false, false, bucket);

        } catch (error) {
            if (error instanceof Error) {
                spinner.fail(chalk.red(`Recording/Processing failed: ${error.message}`));
            }
            process.exit(1);
        } finally {
            if (await fs.pathExists(tempFile)) {
                await fs.remove(tempFile);
            }
            if (convertedPath && await fs.pathExists(convertedPath)) {
                await fs.remove(convertedPath);
            }
        }
    });

// DEFAULT TRANSCRIBE COMMAND
// We map the root action to a specific command to isolate options
program
    .command('transcribe', { isDefault: true })
    .description('Transcribe audio files (Default)')
    .argument('[url]', 'URL of the audio file to transcribe') // Optional arg so we can catch missing URL nicely
    .option('-u, --url <url>', 'URL of the audio file to transcribe (legacy flag)')
    .option('-p, --project <project>', 'Google Cloud Project ID')
    .option('-l, --location <location>', 'Google Cloud Location', 'us-central1')
    .option('-m, --model <model>', 'Google Cloud STT Model', 'chirp')
    .option('-t, --timestamps', 'Enable word-level timestamps', false)
    .option('-d, --diarization', 'Enable speaker diarization', false)
    .option('-b, --bucket <bucket>', 'GCS Bucket for long audio staging')
    .action(async (urlArg, options) => {
        let { url, project, location, model, timestamps, diarization, bucket } = options;

        // Support positional arg OR --url flag
        const targetUrl = urlArg || url;

        // Interactive Mode logic
        if (!targetUrl && process.stdout.isTTY) {
            showBanner();
            const answers = await inquirer.prompt([
                {
                    type: 'input',
                    name: 'url',
                    message: 'Enter the URL of the audio file:',
                    validate: (input: string) => isValidUrl(input) || 'Please enter a valid URL.',
                },
                {
                    type: 'input',
                    name: 'project',
                    message: 'Enter Google Cloud Project ID (optional):',
                    default: project || process.env.GOOGLE_CLOUD_PROJECT,
                },
                {
                    type: 'input',
                    name: 'location',
                    message: 'Enter Google Cloud Location:',
                    default: location || 'us-central1',
                },
                {
                    type: 'input',
                    name: 'model',
                    message: 'Enter STT Model (chirp, chirp-2, etc.):',
                    default: model || 'chirp',
                }
            ]);

            await processTranscription(answers.url, answers.project, answers.location, answers.model, timestamps, diarization, bucket);
            return;
        }

        if (!targetUrl) {
            program.help();
            process.exit(1);
        }

        if (!isValidUrl(targetUrl)) {
            console.error(chalk.red(`Error: Invalid URL: ${targetUrl}`));
            process.exit(1);
        }

        await processTranscription(targetUrl, project, location, model, timestamps, diarization, bucket);
    });

export { program };
