import { v2 } from '@google-cloud/speech';
import { Storage } from '@google-cloud/storage';
import path from 'path';
import fs from 'fs-extra';
import { logger } from '../logger';

export class SttClient {
    private client: v2.SpeechClient;
    private projectId: string;
    private location: string;

    constructor(projectId?: string, location: string = 'us-central1') {
        const clientOptions = location === 'global'
            ? {}
            : { apiEndpoint: `${location}-speech.googleapis.com` };

        this.client = new v2.SpeechClient(clientOptions);

        // Prioritize argument, then env var, then empty (to be resolved later)
        this.projectId = projectId || process.env.GOOGLE_CLOUD_PROJECT || '';
        this.location = location;
    }

    async getProjectId(): Promise<string> {
        if (this.projectId) return this.projectId;
        try {
            logger.info('Project ID not provided. Attempting to detect...');
            this.projectId = await this.client.getProjectId();
            logger.info(`Detected Project ID: ${this.projectId}`);
            return this.projectId;
        } catch (e) {
            throw new Error('Could not determine Google Cloud Project ID. Please provide it via --project or GOOGLE_CLOUD_PROJECT env var.');
        }
    }

    async transcribe(audioPath: string, options: {
        languageCode?: string,
        model?: string,
        enableTimestamps?: boolean,
        enableDiarization?: boolean
    } = {}): Promise<any> {
        try {
            const {
                languageCode = 'en-US',
                model = 'chirp',
                enableTimestamps = false,
                enableDiarization = false
            } = options;

            const projectId = await this.getProjectId();
            logger.info(`Starting transcription for ${audioPath} (Model: ${model}, TS: ${enableTimestamps}, Diarization: ${enableDiarization})`);

            const content = await fs.readFile(audioPath);
            const audio = { content: content.toString('base64') };

            const config: any = {
                autoDecodingConfig: {},
                languageCodes: [languageCode],
                model: model,
                features: {
                    enableWordTimeOffsets: enableTimestamps,
                    diarizationConfig: enableDiarization ? {
                        maxSpeakerCount: 2
                    } : undefined
                }
            };

            // Clean undefined values from config
            if (config.features.diarizationConfig === undefined) {
                delete config.features.diarizationConfig;
            }

            logger.info(`Sending Recognize Request with config: ${JSON.stringify(config, null, 2)}`);
            const [response] = await this.client.recognize({
                recognizer: `projects/${projectId}/locations/${this.location}/recognizers/_`,
                config: config,
                content: audio.content
            } as any);

            logger.info('Transcription completed.');

            const result = response.results?.[0]; // Assuming single segment for file recognize or need to aggregate
            // Actually, response.results is an array of results.

            // simple text aggregation
            const fullText = response.results?.map(r => r.alternatives?.[0].transcript).join('\n') || '';

            // Rich metadata aggregation
            const words: any[] = [];
            if (enableTimestamps || enableDiarization) {
                response.results?.forEach(r => {
                    const alt = r.alternatives?.[0];
                    if (alt?.words) {
                        alt.words.forEach(w => {
                            words.push({
                                word: w.word,
                                start: w.startOffset,
                                end: w.endOffset,
                                speaker: (w as any).speakerTag || undefined // V2 might put speaker tag elsewhere or on the word
                            });
                        });
                    }
                });
            }

            return {
                text: fullText,
                words: words.length > 0 ? words : undefined,
                raw: response
            };

        } catch (error) {
            if (error instanceof Error) {
                logger.error(`STT Failed: ${error.message}`);
                if (error.message.includes('supported') && options.enableDiarization) {
                    logger.warn('Hint: Diarization with Chirp often requires BatchRecognize API, which is not yet implemented in this CLI sync mode.');
                }
            }
            throw error;
        }
    }

    async batchRecognize(
        audioUri: string, // Must be gs://
        bucketName: string,
        options: {
            languageCode?: string,
            model?: string,
            enableTimestamps?: boolean,
            enableDiarization?: boolean
        } = {}
    ): Promise<any> {
        const {
            languageCode = 'en-US',
            model = 'chirp',
            enableTimestamps = false,
            enableDiarization = false
        } = options;

        const projectId = await this.getProjectId();
        logger.info(`Starting Batch Transcription for ${audioUri} (Model: ${model}, TS: ${enableTimestamps}, Diarization: ${enableDiarization})`);

        // Output to specific folder
        const outputUri = `gs://${bucketName}/transcripts/${Date.now()}_translation.json`;

        const config: any = {
            autoDecodingConfig: {},
            languageCodes: [languageCode],
            model: model,
            features: {
                enableWordTimeOffsets: enableTimestamps,
                diarizationConfig: enableDiarization ? {
                    maxSpeakerCount: 2
                } : undefined
            }
        };

        if (config.features.diarizationConfig === undefined) delete config.features.diarizationConfig;

        const request = {
            recognizer: `projects/${projectId}/locations/${this.location}/recognizers/_`,
            config: config,
            files: [{ uri: audioUri }],
            recognitionOutputConfig: {
                gcsOutputConfig: {
                    uri: outputUri
                }
            },
            processingStrategy: 'DYNAMIC_BATCH'
        };

        logger.info(`Submitting Batch Job to ${outputUri}...`);

        const [operation] = await this.client.batchRecognize(request as any);

        logger.info(`Operation Name: ${operation.name}`);

        // Poll for completion
        logger.info('Waiting for operation to complete...');
        try {
            const [response] = await operation.promise();
            logger.info('Batch Operation Completed!');
            return this.processBatchResponse(response, audioUri, bucketName, operation.name || 'unknown_operation');
        } catch (err: any) {
            logger.error(`Batch Operation Failed: ${err.message}`);
            throw err;
        }

    }

    private processBatchResponse(response: any, audioUri: string, bucketName: string, operationName: string): any {
        // Check for specific file results
        const result = response.results?.[audioUri];

        if (result?.error) {
            const msg = result.error.message || 'Unknown Error';
            if (msg.includes('does not have write permissions') || msg.includes('access')) {
                throw new Error(`STT Service Account Permission Error: ${msg}\n\nHint: You must grant the 'Storage Object Admin' role to the service account listed above on your bucket '${bucketName}'.`);
            }
            throw new Error(`Batch Recognizer Error: ${msg}`);
        }

        if (!result?.cloudStorageResult?.uri) {
            // Fallback or error if no URI returned
            logger.warn('No cloudStorageResult.uri found in response. Raw response: ' + JSON.stringify(response));
            throw new Error('Batch operation completed but no output URI was returned.');
        }

        const finalOutputUri = result.cloudStorageResult.uri;
        logger.info(`Found result URI: ${finalOutputUri}`);

        return {
            operation: operationName,
            outputUri: finalOutputUri,
            raw: response
        };
    }

    async readGcsJson(uri: string): Promise<any> {
        // uri: gs://bucket/path/to/file.json
        const match = uri.match(/^gs:\/\/([^\/]+)\/(.+)$/);
        if (!match) throw new Error(`Invalid GCS URI: ${uri}`);
        const [_, bucketName, filePath] = match;

        const storage = new Storage({ projectId: this.projectId });
        const bucket = storage.bucket(bucketName);
        const file = bucket.file(filePath);

        // Add timeout to prevent hangs
        const downloadPromise = file.download();
        const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('GCS Download Timed Out after 30s')), 30000)
        );

        try {
            const [content] = await Promise.race([downloadPromise, timeoutPromise]) as any;
            return JSON.parse(content.toString('utf-8'));
        } catch (error) {
            logger.error(`Failed to read GCS JSON: ${error instanceof Error ? error.message : String(error)}`);
            throw error;
        }
    }
}
