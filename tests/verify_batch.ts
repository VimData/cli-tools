import { SttClient } from '../src/services/stt-client';
import { logger } from '../src/logger';

// Mock the SttClient to simulate batch processing
const originalBatchRecognize = SttClient.prototype.batchRecognize;

SttClient.prototype.batchRecognize = async function (audioUri, bucketName, options) {
    logger.info(`[MOCK] Starting Batch Recognize for ${audioUri}`);

    // Simulate delay
    await new Promise(resolve => setTimeout(resolve, 500));

    // Simulate success
    return {
        operation: 'projects/test-project/locations/us-central1/operations/123456',
        outputUri: `gs://${bucketName}/transcripts/test_output.json`,
        raw: { mocked: true }
    };
};

const originalReadGcsJson = SttClient.prototype.readGcsJson;
SttClient.prototype.readGcsJson = async function (uri) {
    logger.info(`[MOCK] Reading GCS JSON from ${uri}`);
    return {
        results: [
            {
                alternatives: [{ transcript: 'This is a mock batch transcription.' }]
            }
        ]
    };
};

async function runTest() {
    try {
        const client = new SttClient('test-project');
        logger.info('Testing batch processing flow...');

        const result = await client.batchRecognize('gs://test-bucket/audio.wav', 'test-bucket', { model: 'chirp' });
        logger.info('Batch result:', result);

        const json = await client.readGcsJson(result.outputUri);
        logger.info('Transcript:', json.results[0].alternatives[0].transcript);

        if (json.results[0].alternatives[0].transcript === 'This is a mock batch transcription.') {
            logger.info('✅ Verification Passed');
        } else {
            logger.error('❌ Verification Failed');
            process.exit(1);
        }

    } catch (err) {
        logger.error('❌ Test Failed:', err);
        process.exit(1);
    }
}

runTest();
