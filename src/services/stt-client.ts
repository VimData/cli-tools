import { v2 } from '@google-cloud/speech';
import fs from 'fs-extra';
import { logger } from '../logger';

export class SttClient {
    private client: v2.SpeechClient;
    private projectId: string;
    private location: string;

    constructor(projectId: string = process.env.GOOGLE_CLOUD_PROJECT || 'my-project', location: string = 'us-central1') {
        this.client = new v2.SpeechClient();
        this.projectId = projectId;
        this.location = location;
    }

    async transcribe(audioPath: string, languageCode: string = 'en-US'): Promise<any> {
        try {
            logger.info(`Starting transcription for ${audioPath} with Chirp3`);

            const content = await fs.readFile(audioPath);
            const audio = { content: content.toString('base64') };

            const config = {
                autoDecodingConfig: {},
                languageCodes: [languageCode],
                model: 'chirp', // Using 'chirp' model family. For specific version like chirp-2, might need 'chirp-2'
            };

            const request = {
                recognizer: `projects/${this.projectId}/locations/${this.location}/recognizers/_`,
                config: config,
                content: audio.content, // Using content input. Limit is usually 1 minute for synchronous, longer for batch.
                // For Chirp/v2 long formatted audio, we usually need batch recognizer or GCS URI.
                // If content is sent inline, it must be short for standard recognize.
                // Chirp however is designed for long audio.
                // Since we are building a CLI, we should probably default to using a GCS bucket if possible, 
                // but without one, we rely on inline content (limited size) or existing API capabilities.
                // NOTE: If the file is large, inline content will fail.
            };

            // Chirp requires a recognizer. We can use a dynamic one or a created one.
            // v2 requires creating a recognizer or using a parent.
            // Let's rely on default recognizer logic if possible, or simple recognize.

            // Simpler approach for v2: valid project/location is needed. 
            // Recognizer pattern: projects/{project}/locations/{location}/recognizers/{recognizer}

            // Let's assume we use batchRecognize for robustness if we had a bucket.
            // For now, let's try standard recognize.

            logger.info('Sending Recognize Request...');
            const [response] = await this.client.recognize({
                recognizer: `projects/${this.projectId}/locations/${this.location}/recognizers/_`,
                config: config,
                content: audio.content
            } as any);

            logger.info('Transcription completed.');

            // Parse Output
            const results = response.results?.map(result => {
                return result.alternatives?.[0].transcript;
            });

            return {
                text: results?.join('\n') || '',
                raw: response
            };

        } catch (error) {
            if (error instanceof Error) {
                logger.error(`STT Failed: ${error.message}`);
            }
            throw error;
        }
    }
}
