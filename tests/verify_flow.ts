import { DownloaderService } from '../src/services/downloader';
import { ConverterService } from '../src/services/converter';
import { SttClient } from '../src/services/stt-client';
import { program } from '../src/cli';
import * as fs from 'fs';
import * as path from 'path';

// Mock Services
const originalDownload = DownloaderService.prototype.downloadFile;
const originalConvert = ConverterService.prototype.convertM4aToWav;
const originalTranscribe = SttClient.prototype.transcribe;
const originalCleanup = DownloaderService.prototype.cleanupFile;

// Setup Mocks
DownloaderService.prototype.downloadFile = async (url: string) => {
    console.error(`[MOCK] Downloading ${url}`);
    return 'test_audio.m4a'; // Simulate download
};

DownloaderService.prototype.cleanupFile = async (filePath: string) => {
    console.error(`[MOCK] Cleaning up ${filePath}`);
};

ConverterService.prototype.convertM4aToWav = async (inputPath: string) => {
    console.error(`[MOCK] Converting ${inputPath}`);
    return 'test_audio.wav'; // Simulate conversion
};

SttClient.prototype.transcribe = async (audioPath: string) => {
    console.error(`[MOCK] Transcribing ${audioPath}`);
    return { text: 'This is a mock transcription.', raw: {} };
};

// Capture Stdout
const originalStdoutWrite = process.stdout.write;
let output = '';
process.stdout.write = (chunk: any, encoding?: any, callback?: any) => {
    output += chunk.toString();
    return true;
};

// Run CLI
async function runTest() {
    try {
        const testUrl = 'https://example.com/test.m4a';
        console.error('Running CLI integration test...');

        // Mock process.argv
        process.argv = ['node', 'chirp-cli', '--url', testUrl, '--project', 'test-project'];

        // Execute Program
        await program.parseAsync(process.argv);

        // Restore stdout
        process.stdout.write = originalStdoutWrite;

        console.error('\n--- Test Output ---');
        console.error(output);

        // Validate JSON
        try {
            const json = JSON.parse(output);
            if (json.url === testUrl && json.transcription === 'This is a mock transcription.') {
                console.error('✅ Verification Passed: JSON output matches expected schema.');
            } else {
                console.error('❌ Verification Failed: JSON output mismatch.');
                console.error('Expected URL:', testUrl);
                console.error('Actual:', json);
                process.exit(1);
            }
        } catch (e) {
            console.error('❌ Verification Failed: Output is not valid JSON.');
            process.exit(1);
        }

    } catch (err) {
        console.error('❌ Test Failed with error:', err);
        process.exit(1);
    }
}

runTest();
