import { Storage } from '@google-cloud/storage';
import path from 'path';
import { logger } from '../logger';

export class UploaderService {
    private storage: Storage;

    constructor(projectId?: string) {
        this.storage = new Storage({ projectId });
    }

    async uploadFile(localPath: string, bucketName: string, destPath?: string): Promise<string> {
        const fileName = path.basename(localPath);
        const destination = destPath || `uploads/${Date.now()}_${fileName}`;

        logger.info(`Uploading ${localPath} to gs://${bucketName}/${destination}...`);

        try {
            const bucket = this.storage.bucket(bucketName);
            await bucket.upload(localPath, {
                destination: destination,
                metadata: {
                    contentType: 'audio/wav', // Assuming standardized WAV
                },
            });

            const gsUri = `gs://${bucketName}/${destination}`;
            logger.info(`Upload complete: ${gsUri}`);
            return gsUri;
        } catch (error) {
            if (error instanceof Error) {
                logger.error(`Upload failed: ${error.message}`);
            }
            throw error;
        }
    }
}
