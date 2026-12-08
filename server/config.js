import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const PHOTO_ROOT = process.env.PHOTO_ROOT || 'D:\\foto';
export const CACHE_ROOT = path.join(PROJECT_ROOT, '.cache');
export const THUMB_DIR = path.join(CACHE_ROOT, 'thumbs');
export const PREVIEW_DIR = path.join(CACHE_ROOT, 'preview');
export const VIDEO_CACHE_DIR = path.join(CACHE_ROOT, 'video');
export const DB_PATH = path.join(CACHE_ROOT, 'kenangan.db');
export const PORT = Number(process.env.PORT || 4190);
export const HOST = process.env.HOST || '0.0.0.0';
