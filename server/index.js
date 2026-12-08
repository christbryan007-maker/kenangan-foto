import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import express from 'express';
import { HOST, PHOTO_ROOT, PORT, PROJECT_ROOT } from './config.js';
import { ensureCacheDirs, getDb } from './db.js';
import { getScanState, scanPhotoLibrary } from './scanner.js';
import {
  boostInteractivePriority,
  ensurePlayableVideo,
  ensurePreview,
  ensureThumbnail,
  getCacheStats,
  getWarmupState,
  resolveMediaPath,
  startGentlePhotoWarmup,
  warmupAlbumCovers,
} from './media.js';

const execFileAsync = promisify(execFile);

ensureCacheDirs();
const db = getDb();

// Initial scan if DB is empty, or async refresh if already populated
const existingAlbumCount = db.prepare('SELECT COUNT(*) AS c FROM albums').get().c;
if (existingAlbumCount === 0) {
  console.log('[Kenangan] Melakukan scan awal D:\\foto ...');
  const res = scanPhotoLibrary();
  console.log(`[Kenangan] Selesai scan: ${res.albumCount} album, ${res.mediaCount} file (${res.lastDurationMs} ms)`);
} else {
  setTimeout(() => {
    try {
      const res = scanPhotoLibrary();
      console.log(`[Kenangan] Auto-sync selesai: ${res.albumCount} album, ${res.mediaCount} file (${res.lastDurationMs} ms)`);
    } catch (err) {
      console.error('[Kenangan] Auto-sync error:', err.message);
    }
  }, 1500);
}

// Warm up album covers first, then gently pre-generate all remaining thumbnails in background
setTimeout(() => {
  try {
    const covers = db
      .prepare(`
        SELECT m.*
        FROM albums a
        JOIN media m ON m.id = a.cover_media_id
      `)
      .all();
    warmupAlbumCovers(covers).then(() => {
      console.log(`[Kenangan] Cover album siap (${covers.length} cover). Memulai pre-cache thumbnail ringan...`);
      const allMedia = db
        .prepare(`
          SELECT m.*
          FROM media m
          JOIN albums a ON a.id = m.album_id
          ORDER BY a.sort_key DESC, m.sort_order ASC
        `)
        .all();
      startGentlePhotoWarmup(allMedia).then(() => {
        console.log(`[Kenangan] Semua thumbnail (${allMedia.length}) selesai di-cache!`);
      });
    });
  } catch (err) {
    console.error('[Kenangan] Warmup cover error:', err.message);
  }
}, 2500);

const app = express();
app.use(express.json({ limit: '1mb' }));

// Lightweight gzip compression for JSON API responses (cuts payload ~80% over mobile/Tailscale)
app.use('/api', (req, res, next) => {
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (!acceptEnc.includes('gzip')) return next();
  const origJson = res.json.bind(res);
  res.json = (body) => {
    const raw = Buffer.from(JSON.stringify(body));
    if (raw.length < 1024) return origJson(body);
    zlib.gzip(raw, (err, gz) => {
      if (err) return origJson(body);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', gz.length);
      res.end(gz);
    });
    return res;
  };
  next();
});

// Cached Tailscale info helper
let cachedNetInfo = null;
let cachedNetInfoAt = 0;

async function getNetworkInfo() {
  if (cachedNetInfo && Date.now() - cachedNetInfoAt < 30000) {
    return cachedNetInfo;
  }
  const lanIps = [];
  const ifaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('100.') || addr.address.startsWith('198.18.') || addr.address.startsWith('169.254.')) continue;
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(addr.address)) {
        lanIps.push({ name, ip: addr.address });
      }
    }
  }

  let tailscaleIp = null;
  let tailscaleDns = null;
  let tailscaleHttpsUrl = null;
  try {
    const { stdout } = await execFileAsync('tailscale', ['status', '--json'], {
      timeout: 4000,
      windowsHide: true,
    });
    const ts = JSON.parse(stdout);
    tailscaleIp = ts.Self?.TailscaleIPs?.find((ip) => !ip.includes(':')) || null;
    const dns = ts.Self?.DNSName ? ts.Self.DNSName.replace(/\.$/, '') : null;
    tailscaleDns = dns;
    if (dns) {
      const httpsPort = process.env.TAILSCALE_HTTPS_PORT || '8447';
      tailscaleHttpsUrl = httpsPort === '443' ? `https://${dns}` : `https://${dns}:${httpsPort}`;
    }
  } catch {
    // Tailscale CLI unavailable or stopped
  }

  cachedNetInfo = {
    port: PORT,
    lanUrl: lanIps[0] ? `http://${lanIps[0].ip}:${PORT}` : `http://localhost:${PORT}`,
    tailscaleIp,
    tailscaleUrl: tailscaleIp ? `http://${tailscaleIp}:${PORT}` : null,
    tailscaleDns,
    tailscaleHttpsUrl,
  };
  cachedNetInfoAt = Date.now();
  return cachedNetInfo;
}

// Helper for HTTP Range streaming (required for iOS Safari video playback)
function streamFileWithRange(req, res, filePath, mimeType, downloadName = null) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=604800');
  if (downloadName) {
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(downloadName)}"`);
  }

  const range = req.headers.range;
  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (start >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', chunkSize);
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.setHeader('Content-Length', fileSize);
    fs.createReadStream(filePath).pipe(res);
  }
}

// ─── API ROUTES ────────────────────────────────────────────────────────────────

app.get('/api/overview', (req, res) => {
  const stats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM albums) AS albumCount,
      (SELECT COUNT(*) FROM media WHERE media_type = 'photo') AS photoCount,
      (SELECT COUNT(*) FROM media WHERE media_type = 'video') AS videoCount,
      (SELECT COUNT(*) FROM media WHERE is_favorite = 1) AS favoriteCount,
      (SELECT COALESCE(SUM(size_bytes), 0) FROM media) AS totalBytes,
      (SELECT MIN(year) FROM albums WHERE year IS NOT NULL) AS minYear,
      (SELECT MAX(year) FROM albums WHERE year IS NOT NULL) AS maxYear
  `).get();

  const years = db.prepare(`
    SELECT year, COUNT(*) AS albumCount, SUM(photo_count + video_count) AS mediaCount
    FROM albums
    WHERE year IS NOT NULL
    GROUP BY year
    ORDER BY year DESC
  `).all();

  // Current month memories across all years
  const currentMonth = new Date().getMonth() + 1;
  const thisMonthAlbums = db.prepare(`
    SELECT * FROM albums
    WHERE month = ? AND (photo_count + video_count) > 0
    ORDER BY year DESC
  `).all(currentMonth);

  // Random memory hero (prefer albums with photos)
  const heroAlbums = db.prepare(`
    SELECT * FROM albums
    WHERE photo_count >= 5
    ORDER BY RANDOM()
    LIMIT 6
  `).all();

  // Random photos for instant "Kenangan Acak" showcase
  const randomMemories = db.prepare(`
    SELECT m.*, a.title AS album_title, a.date_label AS album_date, a.year AS album_year
    FROM media m
    JOIN albums a ON a.id = m.album_id
    WHERE m.media_type = 'photo'
    ORDER BY RANDOM()
    LIMIT 18
  `).all();

  const latestAlbums = db.prepare(`
    SELECT * FROM albums
    WHERE (photo_count + video_count) > 0
    ORDER BY sort_key DESC
    LIMIT 8
  `).all();

  res.json({
    stats,
    years,
    currentMonth,
    thisMonthAlbums,
    heroAlbums,
    randomMemories,
    latestAlbums,
  });
});

app.get('/api/memories/random', (req, res) => {
  const limit = Math.min(60, Math.max(1, Number(req.query.limit || 24)));
  const items = db.prepare(`
    SELECT m.*, a.title AS album_title, a.date_label AS album_date, a.year AS album_year
    FROM media m
    JOIN albums a ON a.id = m.album_id
    WHERE m.media_type = 'photo'
    ORDER BY RANDOM()
    LIMIT ?
  `).all(limit);
  res.json({ items });
});

app.get('/api/albums', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const year = req.query.year ? Number(req.query.year) : null;
  const sort = req.query.sort === 'asc' ? 'ASC' : 'DESC';

  let sql = `SELECT * FROM albums WHERE (photo_count + video_count) > 0`;
  const params = [];

  if (year !== null && !Number.isNaN(year)) {
    if (year === 0) {
      sql += ` AND year IS NULL`;
    } else {
      sql += ` AND (year = ? OR (year <= ? AND year_end >= ?))`;
      params.push(year, year, year);
    }
  }

  if (q) {
    sql += ` AND (LOWER(title) LIKE ? OR LOWER(folder_name) LIKE ? OR LOWER(date_label) LIKE ? OR LOWER(note) LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  sql += ` ORDER BY CASE WHEN year IS NULL THEN 1 ELSE 0 END ASC, sort_key ${sort}`;
  const albums = db.prepare(sql).all(...params);
  res.json({ albums });
});

app.get('/api/albums/:id', (req, res) => {
  const id = Number(req.params.id);
  const album = db.prepare('SELECT * FROM albums WHERE id = ?').get(id);
  if (!album) return res.status(404).json({ error: 'Album tidak ditemukan' });

  const filter = req.query.type;
  let mediaSql = `
    SELECT m.*, a.title AS album_title, a.date_label AS album_date, a.year AS album_year
    FROM media m
    JOIN albums a ON a.id = m.album_id
    WHERE m.album_id = ?
  `;
  const params = [id];
  if (filter === 'photo' || filter === 'video') {
    mediaSql += ` AND m.media_type = ?`;
    params.push(filter);
  }
  mediaSql += ` ORDER BY m.sort_order ASC`;

  const items = db.prepare(mediaSql).all(...params);
  res.json({ album, items });
});

app.post('/api/albums/:id/cover', (req, res) => {
  const albumId = Number(req.params.id);
  const mediaId = Number(req.body?.mediaId);
  const media = db.prepare('SELECT id FROM media WHERE id = ? AND album_id = ?').get(mediaId, albumId);
  if (!media) return res.status(404).json({ error: 'Foto tidak ditemukan di album ini' });

  db.prepare('UPDATE albums SET cover_media_id = ?, custom_cover = 1 WHERE id = ?').run(mediaId, albumId);
  res.json({ ok: true, cover_media_id: mediaId });
});

app.put('/api/albums/:id/note', (req, res) => {
  const albumId = Number(req.params.id);
  const note = String(req.body?.note || '').slice(0, 2000);
  const info = db.prepare('UPDATE albums SET note = ? WHERE id = ?').run(note, albumId);
  if (info.changes === 0) return res.status(404).json({ error: 'Album tidak ditemukan' });
  res.json({ ok: true, note });
});

app.get('/api/favorites', (req, res) => {
  const items = db.prepare(`
    SELECT m.*, a.title AS album_title, a.date_label AS album_date, a.year AS album_year
    FROM media m
    JOIN albums a ON a.id = m.album_id
    WHERE m.is_favorite = 1
    ORDER BY m.favorite_at DESC, m.id DESC
  `).all();
  res.json({ items });
});

app.post('/api/favorites/:mediaId', (req, res) => {
  const mediaId = Number(req.params.mediaId);
  const row = db.prepare('SELECT id, is_favorite FROM media WHERE id = ?').get(mediaId);
  if (!row) return res.status(404).json({ error: 'Media tidak ditemukan' });

  const next = row.is_favorite ? 0 : 1;
  db.prepare('UPDATE media SET is_favorite = ?, favorite_at = ? WHERE id = ?').run(
    next,
    next ? Date.now() : null,
    mediaId
  );
  res.json({ id: mediaId, is_favorite: next });
});

app.get('/api/thumb/:id', async (req, res) => {
  try {
    boostInteractivePriority(1500);
    const media = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id));
    if (!media) return res.status(404).end();
    const thumbPath = await ensureThumbnail(media);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(thumbPath, { dotfiles: 'allow' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/preview/:id', async (req, res) => {
  try {
    const media = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id));
    if (!media) return res.status(404).end();
    if (media.media_type === 'video') {
      const thumbPath = await ensureThumbnail(media);
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(thumbPath, { dotfiles: 'allow' });
    }
    const { filePath, mimeType } = await ensurePreview(media);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath, { dotfiles: 'allow' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/video/:id', async (req, res) => {
  try {
    const media = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id));
    if (!media || media.media_type !== 'video') return res.status(404).end();
    const { filePath, mimeType } = await ensurePlayableVideo(media);
    streamFileWithRange(req, res, filePath, mimeType);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/original/:id', (req, res) => {
  try {
    const media = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id));
    if (!media) return res.status(404).end();
    const absPath = resolveMediaPath(media.rel_path);
    const download = req.query.download === '1' ? media.filename : null;
    streamFileWithRange(req, res, absPath, media.mime_type, download);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/rescan', (req, res) => {
  try {
    const result = scanPhotoLibrary();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/status', async (req, res) => {
  const mem = process.memoryUsage();
  const cache = getCacheStats();
  const net = await getNetworkInfo();
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM albums) AS albumCount,
      (SELECT COUNT(*) FROM media WHERE media_type = 'photo') AS photoCount,
      (SELECT COUNT(*) FROM media WHERE media_type = 'video') AS videoCount,
      (SELECT COUNT(*) FROM media WHERE is_favorite = 1) AS favoriteCount,
      (SELECT COALESCE(SUM(size_bytes), 0) FROM media) AS totalBytes
  `).get();

  res.json({
    photoRoot: PHOTO_ROOT,
    uptimeSec: Math.round(process.uptime()),
    memoryMb: Math.round(mem.rss / (1024 * 1024)),
    heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
    scan: getScanState(),
    warmup: getWarmupState(),
    cache,
    totals,
    network: net,
  });
});

// Serve built PWA static files
const distDir = path.join(PROJECT_ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, {
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html') || filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));

  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  console.log(`[Kenangan] Server berjalan di http://127.0.0.1:${PORT}`);
  console.log(`[Kenangan] Folder foto (read-only): ${PHOTO_ROOT}`);
});
