import { URL } from 'url';
import path from 'path';

export const isValidUrl = (input: string): boolean => {
    try {
        new URL(input);
        return true;
    } catch {
        return false;
    }
};

export const getFileExtension = (filename: string): string => {
    return path.extname(filename).toLowerCase();
};

export const isAudioFile = (filename: string): boolean => {
    const ext = getFileExtension(filename);
    return ['.m4a', '.wav', '.mp3'].includes(ext);
};
