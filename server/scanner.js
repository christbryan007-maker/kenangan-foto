import fs from 'node:fs';
import path from 'node:path';
import { PHOTO_ROOT } from './config.js';
import { getDb } from './db.js';

const PHOTO_EXTS = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
]);

const VIDEO_EXTS = new Map([
  ['.mp4', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.m4v', 'video/mp4'],
  ['.avi', 'video/x-msvideo'],
]);

const MONTHS_ID = [
  '', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const LOWERCASE_WORDS = new Set(['dan', 'di', 'ke', 'dari', 'yang', 'and', 'of', 'the', 'in', 'with']);
const UPPERCASE_WORDS = new Set(['smp', 'sma', 'sd', 'tk', 'ta', 'kl', 'sg', 'usa', 'uk', 'vip', 'imlek']);

function smartTitleCase(raw) {
  const cleaned = raw
    .replace(/[_]+/g, ' ')
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return 'Album Kenangan';

  return cleaned
    .split(' ')
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (lower === '&' || lower === '+') return lower;
      if (UPPERCASE_WORDS.has(lower)) {
        return lower === 'imlek' ? 'Imlek' : lower.toUpperCase();
      }
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      // Handle typos/possessives gracefully while keeping readability
      if (/^\d/.test(word)) return word.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function parseAlbumFolder(folderName) {
  const trimmed = folderName.trim();
  let year = null;
  let yearEnd = null;
  let month = null;
  let rest = trimmed;

  // Pattern 1: "2005-05 & 2010-05 bryan foto studio" or "2006-01 2007-02 imlek" or "2006-04 2008-04 2010-04 ultah erwin"
  const multiDate = trimmed.match(/^((?:(?:19|20)\d{2}-\d{2}(?:\s*&\s*|\s+)){2,})(.+)$/);
  if (multiDate) {
    const dates = [...multiDate[1].matchAll(/((?:19|20)\d{2})-(\d{2})/g)];
    year = Number(dates[0][1]);
    month = Math.min(12, Math.max(1, Number(dates[0][2])));
    yearEnd = Number(dates[dates.length - 1][1]);
    rest = multiDate[2].trim();
  } else {
    // Pattern 2: "2004-2008 bryan dan anan"
    const yearRange = trimmed.match(/^((?:19|20)\d{2})-((?:19|20)\d{2})\s+(.+)$/);
    if (yearRange) {
      year = Number(yearRange[1]);
      yearEnd = Number(yearRange[2]);
      rest = yearRange[3].trim();
    } else {
      // Pattern 3: "2023-06-08 carol lulus smp"
      const fullDate = trimmed.match(/^((?:19|20)\d{2})-(\d{2})-(\d{2})\s+(.+)$/);
      if (fullDate) {
        year = Number(fullDate[1]);
        month = Math.min(12, Math.max(1, Number(fullDate[2])));
        rest = fullDate[4].trim();
      } else {
        // Pattern 4: "2008-0105 bryan" (YYYY-MMdd or MM-MM)
        const compactMonth = trimmed.match(/^((?:19|20)\d{2})-(\d{2})\d{2}\s+(.+)$/);
        if (compactMonth) {
          year = Number(compactMonth[1]);
          month = Math.min(12, Math.max(1, Number(compactMonth[2])));
          rest = compactMonth[3].trim();
        } else {
          // Pattern 5: "2009-09 11 puncak" (YYYY-MM MM title)
          const monthPair = trimmed.match(/^((?:19|20)\d{2})-(\d{2})\s+\d{2}\s+(.+)$/);
          if (monthPair) {
            year = Number(monthPair[1]);
            month = Math.min(12, Math.max(1, Number(monthPair[2])));
            rest = monthPair[3].trim();
          } else {
            // Pattern 6: "2003-09 foto kawin" or "2020-08bryan birthday"
            const yearMonth = trimmed.match(/^((?:19|20)\d{2})-(\d{2})\s*(.+)$/);
            if (yearMonth) {
              year = Number(yearMonth[1]);
              month = Math.min(12, Math.max(1, Number(yearMonth[2])));
              rest = yearMonth[3].trim();
            } else {
              // Pattern 7: "2026 BRYAN GLADYS GRADU PHOTOS"
              const yearOnly = trimmed.match(/^((?:19|20)\d{2})\s+(.+)$/);
              if (yearOnly) {
                year = Number(yearOnly[1]);
                rest = yearOnly[2].trim();
              }
            }
          }
        }
      }
    }
  }

  let dateLabel = 'Koleksi Lain';
  if (year && yearEnd && yearEnd !== year) {
    dateLabel = `${year}–${yearEnd}`;
  } else if (year && month && month >= 1 && month <= 12) {
    dateLabel = `${MONTHS_ID[month]} ${year}`;
  } else if (year) {
    dateLabel = `${year}`;
  }

  const title = smartTitleCase(rest || trimmed);
  const sortYear = year ? String(year).padStart(4, '0') : '0000';
  const sortMonth = month ? String(month).padStart(2, '0') : '00';
  const sortKey = `${sortYear}-${sortMonth}-${trimmed.toLowerCase()}`;

  return { year, yearEnd, month, dateLabel, title, sortKey };
}

function detectExtensionlessMedia(absPath) {
  let fd;
  try {
    fd = fs.openSync(absPath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { mediaType: 'photo', mimeType: 'image/jpeg', ext: '.jpg' };
    }
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { mediaType: 'photo', mimeType: 'image/png', ext: '.png' };
    }
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
      return { mediaType: 'photo', mimeType: 'image/gif', ext: '.gif' };
    }
    if (bytesRead >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      return { mediaType: 'video', mimeType: 'video/mp4', ext: '.mp4' };
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function classifyFile(absPath, filename) {
  const ext = path.extname(filename).toLowerCase();
  if (PHOTO_EXTS.has(ext)) {
    return { mediaType: 'photo', mimeType: PHOTO_EXTS.get(ext), ext };
  }
  if (VIDEO_EXTS.has(ext)) {
    return { mediaType: 'video', mimeType: VIDEO_EXTS.get(ext), ext };
  }
  if (ext === '') {
    return detectExtensionlessMedia(absPath);
  }
  return null;
}

function walkFiles(dirPath, out = []) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

let scanState = {
  scanning: false,
  lastScanAt: null,
  lastDurationMs: 0,
  albumCount: 0,
  mediaCount: 0,
  error: null,
};

export function getScanState() {
  return { ...scanState };
}

export function scanPhotoLibrary() {
  if (scanState.scanning) return scanState;
  const started = Date.now();
  scanState.scanning = true;
  scanState.error = null;

  try {
    if (!fs.existsSync(PHOTO_ROOT)) {
      throw new Error(`Folder foto tidak ditemukan: ${PHOTO_ROOT}`);
    }

    const db = getDb();
    const topEntries = fs
      .readdirSync(PHOTO_ROOT, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'));

    const upsertAlbum = db.prepare(`
      INSERT INTO albums (folder_name, title, year, year_end, month, date_label, sort_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(folder_name) DO UPDATE SET
        title = excluded.title,
        year = excluded.year,
        year_end = excluded.year_end,
        month = excluded.month,
        date_label = excluded.date_label,
        sort_key = excluded.sort_key,
        updated_at = excluded.updated_at
      RETURNING id, custom_cover, cover_media_id
    `);

    const upsertMedia = db.prepare(`
      INSERT INTO media (album_id, rel_path, filename, media_type, mime_type, ext, size_bytes, mtime_ms, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(rel_path) DO UPDATE SET
        album_id = excluded.album_id,
        filename = excluded.filename,
        media_type = excluded.media_type,
        mime_type = excluded.mime_type,
        ext = excluded.ext,
        size_bytes = excluded.size_bytes,
        mtime_ms = excluded.mtime_ms,
        sort_order = excluded.sort_order
    `);

    const updateAlbumStats = db.prepare(`
      UPDATE albums
      SET photo_count = ?, video_count = ?, total_bytes = ?, cover_media_id = ?
      WHERE id = ?
    `);

    const getExistingAlbumMedia = db.prepare(`
      SELECT id, rel_path FROM media WHERE album_id = ?
    `);
    const deleteMediaById = db.prepare(`DELETE FROM media WHERE id = ?`);
    const findDefaultCover = db.prepare(`
      SELECT id FROM media
      WHERE album_id = ?
      ORDER BY CASE WHEN media_type = 'photo' THEN 0 ELSE 1 END, sort_order ASC
      LIMIT 1
    `);

    const now = Date.now();
    const seenFolders = new Set();
    let totalMedia = 0;

    db.exec('BEGIN');
    try {
      for (const dirEntry of topEntries) {
        const folderName = dirEntry.name;
        seenFolders.add(folderName);
        const parsed = parseAlbumFolder(folderName);
        const albumRow = upsertAlbum.get(
          folderName,
          parsed.title,
          parsed.year,
          parsed.yearEnd,
          parsed.month,
          parsed.dateLabel,
          parsed.sortKey,
          now
        );
        const albumId = albumRow.id;
        const folderAbs = path.join(PHOTO_ROOT, folderName);
        const allFiles = walkFiles(folderAbs);

        const mediaItems = [];
        for (const absPath of allFiles) {
          const filename = path.basename(absPath);
          const info = classifyFile(absPath, filename);
          if (!info) continue;
          const stat = fs.statSync(absPath);
          if (stat.size === 0) continue;
          const relPath = path.relative(PHOTO_ROOT, absPath).split(path.sep).join('/');
          mediaItems.push({
            relPath,
            filename,
            mediaType: info.mediaType,
            mimeType: info.mimeType,
            ext: info.ext,
            sizeBytes: stat.size,
            mtimeMs: Math.round(stat.mtimeMs),
          });
        }

        // Natural sort by filename inside each album
        const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
        mediaItems.sort((a, b) => collator.compare(a.filename, b.filename));

        const seenPaths = new Set();
        let photoCount = 0;
        let videoCount = 0;
        let totalBytes = 0;

        for (let i = 0; i < mediaItems.length; i++) {
          const item = mediaItems[i];
          seenPaths.add(item.relPath);
          if (item.mediaType === 'photo') photoCount++;
          else videoCount++;
          totalBytes += item.sizeBytes;
          upsertMedia.run(
            albumId,
            item.relPath,
            item.filename,
            item.mediaType,
            item.mimeType,
            item.ext,
            item.sizeBytes,
            item.mtimeMs,
            i
          );
        }

        // Remove stale media in this album
        const existingRows = getExistingAlbumMedia.all(albumId);
        for (const row of existingRows) {
          if (!seenPaths.has(row.rel_path)) {
            deleteMediaById.run(row.id);
          }
        }

        let coverId = albumRow.cover_media_id;
        const coverValid = coverId
          ? db.prepare('SELECT id FROM media WHERE id = ? AND album_id = ?').get(coverId, albumId)
          : null;
        if (!albumRow.custom_cover || !coverValid) {
          const fallback = findDefaultCover.get(albumId);
          coverId = fallback ? fallback.id : null;
        }

        updateAlbumStats.run(photoCount, videoCount, totalBytes, coverId, albumId);
        totalMedia += mediaItems.length;
      }

      // Remove albums that no longer exist on disk
      const allAlbums = db.prepare('SELECT id, folder_name FROM albums').all();
      const deleteAlbum = db.prepare('DELETE FROM albums WHERE id = ?');
      for (const alb of allAlbums) {
        if (!seenFolders.has(alb.folder_name)) {
          deleteAlbum.run(alb.id);
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    scanState = {
      scanning: false,
      lastScanAt: Date.now(),
      lastDurationMs: Date.now() - started,
      albumCount: seenFolders.size,
      mediaCount: totalMedia,
      error: null,
    };
    return scanState;
  } catch (err) {
    scanState.scanning = false;
    scanState.error = err.message;
    throw err;
  }
}
