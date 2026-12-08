import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CACHE_ROOT, DB_PATH, PREVIEW_DIR, THUMB_DIR, VIDEO_CACHE_DIR } from './config.js';

let dbInstance = null;

export function ensureCacheDirs() {
  for (const dir of [CACHE_ROOT, THUMB_DIR, PREVIEW_DIR, VIDEO_CACHE_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getDb() {
  if (dbInstance) return dbInstance;
  ensureCacheDirs();
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA cache_size = -16000;

    CREATE TABLE IF NOT EXISTS albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_name TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      year INTEGER,
      year_end INTEGER,
      month INTEGER,
      date_label TEXT NOT NULL,
      sort_key TEXT NOT NULL,
      cover_media_id INTEGER,
      custom_cover INTEGER DEFAULT 0,
      note TEXT DEFAULT '',
      photo_count INTEGER DEFAULT 0,
      video_count INTEGER DEFAULT 0,
      total_bytes INTEGER DEFAULT 0,
      updated_at INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      rel_path TEXT UNIQUE NOT NULL,
      filename TEXT NOT NULL,
      media_type TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      ext TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      mtime_ms INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      duration_sec REAL,
      is_favorite INTEGER DEFAULT 0,
      favorite_at INTEGER,
      sort_order INTEGER DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_albums_year ON albums(year);
    CREATE INDEX IF NOT EXISTS idx_albums_sort ON albums(sort_key);
    CREATE INDEX IF NOT EXISTS idx_media_album ON media(album_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_media_fav ON media(is_favorite, favorite_at);
    CREATE INDEX IF NOT EXISTS idx_media_type ON media(media_type);
  `);
  dbInstance = db;
  return db;
}
