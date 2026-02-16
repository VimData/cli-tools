import { Command } from 'commander';
import { logger } from './logger';
import { DownloaderService } from './services/downloader';
import { ConverterService } from './services/converter';
import { SttClient } from './services/stt-client';
import { isValidUrl, isAudioFile, getFileExtension } from './utils/validators';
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

const processTranscription = async (url: string, project: string | undefined, location: string) => {
    const downloader = new DownloaderService();
    const converter = new ConverterService();
    const stt = new SttClient(project, location);

    let localFilePath: string | null = null;
    let convertedFilePath: string | null = null;

    const spinner = ora();

    try {
        // 1. Download
        spinner.start(`Downloading file from ${chalk.cyan(url)}...`);
        localFilePath = await downloader.downloadFile(url);
        spinner.succeed(`Downloaded: ${chalk.green(localFilePath)}`);

        // 2. Check Extension & Convert if needed
        if (!isAudioFile(localFilePath)) {
            spinner.warn(chalk.yellow(`Warning: File extension ${getFileExtension(localFilePath)} might not be supported.`));
        }

        spinner.start('Checking/Converting audio...');
        convertedFilePath = await converter.convertM4aToWav(localFilePath);
        if (convertedFilePath !== localFilePath) {
            spinner.succeed(`Converted to: ${chalk.green(convertedFilePath)}`);
        } else {
            spinner.info('No conversion needed.');
        }

        // 3. Transcribe
        spinner.start('Transcribing with Chirp3...');
        const transcription = await stt.transcribe(convertedFilePath);
        spinner.succeed('Transcription completed!');

        // 4. Output
        // We strictly use console.log ONLY for the final JSON output
        console.log(JSON.stringify({
            url: url,
            transcription: transcription.text,
            metadata: {
                original_file: path.basename(localFilePath!),
                converted: localFilePath !== convertedFilePath
            }
        }, null, 2));

    } catch (error) {
        if (error instanceof Error) {
            spinner.fail(chalk.red(`Process failed: ${error.message}`));
            logger.error(`Process failed: ${error.message}`);
            // Only output error JSON if we are likely in a piped context (not interactive)
            // But for SAFETY, let's always output standard error to stderr and maybe a JSON error to stdout if requested?
            // The user request was "proper logs... simple and easy".
            // Let's stick to standard error on stderr, and if it's a CLI tool meant for chaining, 
            // maybe we should separate "UI" from "Data".
            // Current approach: Logs/UI -> Stderr. Data -> Stdout.

            // If we want to support chaining even on error, we might output JSON to stdout.
            // console.log(JSON.stringify({ error: error.message })); 
        }
        process.exit(1);
    } finally {
        // Cleanup
        if (localFilePath) await downloader.cleanupFile(localFilePath);
        if (convertedFilePath && convertedFilePath !== localFilePath) await downloader.cleanupFile(convertedFilePath);
    }
};

program
    .name('chirp-cli')
    .description('CLI to transcribe audio files using Google Chirp3')
    .version('1.0.0')
    .option('-u, --url <url>', 'URL of the audio file to transcribe')
    .option('-p, --project <project>', 'Google Cloud Project ID')
    .option('-l, --location <location>', 'Google Cloud Location', 'us-central1')
    .action(async (options) => {
        let { url, project, location } = options;

        // Check if we are running in an interactive TTY and no URL is provided
        if (!url && process.stdout.isTTY) {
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
                }
            ]);
            url = answers.url;
            project = answers.project;
            location = answers.location;
        }

        if (!url) {
            console.error(chalk.red('Error: URL is required. Use --url or run in interactive mode.'));
            process.exit(1);
        }

        // Check for valid URL before processing
        if (!isValidUrl(url)) {
            console.error(chalk.red(`Error: Invalid URL: ${url}`));
            process.exit(1);
        }

        await processTranscription(url, project, location);
    });

export { program };
