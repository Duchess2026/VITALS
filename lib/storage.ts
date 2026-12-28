import path from 'node:path';
export const storageDir = () => path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.STORAGE_DIR || 'storage');
