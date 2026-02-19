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


