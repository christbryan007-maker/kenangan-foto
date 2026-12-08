import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { PHOTO_ROOT, PREVIEW_DIR, THUMB_DIR, VIDEO_CACHE_DIR } from './config.js';

const execFileAsync = promisify(execFile);

// Keep libvips cache low so autostart stays lightweight, while allowing multi-core decode for snappy previews
sharp.cache({ memory: 30, files: 10, items: 40 });
sharp.concurrency(4);

const inFlight = new Map();
const videoCodecCache = new Map();
let pauseWarmupUntil = 0;

export function boostInteractivePriority(ms = 3000) {
  pauseWarmupUntil = Math.max(pauseWarmupUntil, Date.now() + ms);
}

export function resolveMediaPath(relPath) {
  const full = path.resolve(PHOTO_ROOT, relPath);
  const rootWithSep = PHOTO_ROOT.endsWith(path.sep) ? PHOTO_ROOT : PHOTO_ROOT + path.sep;
  if (!full.toLowerCase().startsWith(rootWithSep.toLowerCase())) {
    throw new Error('Invalid media path');
  }
  return full;
}

function dedupe(key, fn) {
  if (inFlight.has(key)) return inFlight.get(key);
  const p = Promise.resolve()
    .then(fn)
    .finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

async function runFfmpegFrame(absPath, outJpg, seekSeconds) {
  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-ss', String(seekSeconds),
      '-i', absPath,
      '-frames:v', '1',
      '-q:v', '3',
      '-vf', "scale='min(640,iw)':-2",
      outJpg,
    ],
    { timeout: 20000, windowsHide: true }
  );
}

export async function ensureThumbnail(media) {
  const outPath = path.join(THUMB_DIR, `${media.id}.webp`);
  if (fs.existsSync(outPath)) return outPath;

  return dedupe(`thumb:${media.id}`, async () => {
    if (fs.existsSync(outPath)) return outPath;
    const absPath = resolveMediaPath(media.rel_path);
    const tmpPath = `${outPath}.${process.pid}.${Date.now()}.tmp`;

    if (media.media_type === 'video') {
      const tmpJpg = path.join(THUMB_DIR, `${media.id}.frame.jpg`);
      try {
        try {
          await runFfmpegFrame(absPath, tmpJpg, 1);
        } catch {
          await runFfmpegFrame(absPath, tmpJpg, 0);
        }
        if (!fs.existsSync(tmpJpg)) {
          await runFfmpegFrame(absPath, tmpJpg, 0);
        }
        await sharp(tmpJpg, { failOn: 'none' })
          .resize(300, 300, { fit: 'cover', position: 'centre', fastShrinkOnLoad: true })
          .webp({ quality: 72, effort: 2 })
          .toFile(tmpPath);
        fs.renameSync(tmpPath, outPath);
        return outPath;
      } finally {
        try { fs.unlinkSync(tmpJpg); } catch {}
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      }
    }

    try {
      await sharp(absPath, { failOn: 'none', animated: false })
        .rotate()
        .resize(300, 300, { fit: 'cover', position: 'centre', fastShrinkOnLoad: true })
        .webp({ quality: 72, effort: 2 })
        .toFile(tmpPath);
      fs.renameSync(tmpPath, outPath);
      return outPath;
    } catch (err) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      throw err;
    }
  });
}

export async function ensurePreview(media) {
  boostInteractivePriority(3000);
  const absPath = resolveMediaPath(media.rel_path);

  // Serve GIFs and already-lightweight JPEGs (< 900 KB) directly with zero transcoding (~2 ms)
  if (media.ext === '.gif') {
    return { filePath: absPath, mimeType: 'image/gif' };
  }
  if ((media.ext === '.jpg' || media.ext === '.jpeg') && media.size_bytes < 900_000) {
    return { filePath: absPath, mimeType: 'image/jpeg' };
  }

  const outPath = path.join(PREVIEW_DIR, `${media.id}.jpg`);
  if (fs.existsSync(outPath)) {
    return { filePath: outPath, mimeType: 'image/jpeg' };
  }

  await dedupe(`preview:${media.id}`, async () => {
    if (fs.existsSync(outPath)) return;
    const tmpPath = `${outPath}.${process.pid}.${Date.now()}.tmp`;
    try {
      await sharp(absPath, { failOn: 'none', animated: false })
        .rotate()
        .resize(1440, 1440, { fit: 'inside', withoutEnlargement: true, fastShrinkOnLoad: true })
        .jpeg({ quality: 82, progressive: true })
        .toFile(tmpPath);
      fs.renameSync(tmpPath, outPath);
    } catch (err) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      throw err;
    }
  });

  return { filePath: outPath, mimeType: 'image/jpeg' };
}

async function probeVideoInfo(absPath) {
  if (videoCodecCache.has(absPath)) return videoCodecCache.get(absPath);
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=codec_name,pix_fmt',
        '-of', 'json',
        absPath,
      ],
      { timeout: 10000, windowsHide: true }
    );
    const parsed = JSON.parse(stdout);
    const stream = parsed.streams?.[0] || {};
    const info = {
      codec: (stream.codec_name || '').toLowerCase(),
      pixFmt: (stream.pix_fmt || '').toLowerCase(),
    };
    videoCodecCache.set(absPath, info);
    return info;
  } catch {
    return { codec: 'unknown', pixFmt: '' };
  }
}

export async function ensurePlayableVideo(media) {
  const absPath = resolveMediaPath(media.rel_path);
  const cachedMp4 = path.join(VIDEO_CACHE_DIR, `${media.id}.mp4`);
  if (fs.existsSync(cachedMp4)) {
    return { filePath: cachedMp4, mimeType: 'video/mp4' };
  }

  let needsTranscode = media.ext === '.avi';
  if (!needsTranscode) {
    const info = await probeVideoInfo(absPath);
    // iOS Safari plays H.264 (yuv420p) and HEVC in MP4/MOV natively.
    // Old digital cameras often used MJPEG or MPEG4 Part 2 in MOV/AVI.
    const iosOkCodec = info.codec === 'h264' || info.codec === 'hevc';
    if (!iosOkCodec) {
      needsTranscode = true;
    }
  }

  if (!needsTranscode) {
    return {
      filePath: absPath,
      mimeType: media.ext === '.mov' ? 'video/quicktime' : 'video/mp4',
    };
  }

  await dedupe(`video:${media.id}`, async () => {
    if (fs.existsSync(cachedMp4)) return;
    const tmpMp4 = path.join(VIDEO_CACHE_DIR, `${media.id}.tmp.mp4`);
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i', absPath,
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '22',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          tmpMp4,
        ],
        { timeout: 180000, windowsHide: true }
      );
      fs.renameSync(tmpMp4, cachedMp4);
    } catch (err) {
      try { if (fs.existsSync(tmpMp4)) fs.unlinkSync(tmpMp4); } catch {}
      throw err;
    }
  });

  return { filePath: cachedMp4, mimeType: 'video/mp4' };
}

export function getCacheStats() {
  let thumbCount = 0;
  let previewCount = 0;
  let videoCount = 0;
  let totalBytes = 0;

  for (const [dir, key] of [
    [THUMB_DIR, 'thumb'],
    [PREVIEW_DIR, 'preview'],
    [VIDEO_CACHE_DIR, 'video'],
  ]) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir);
    for (const name of entries) {
      if (name.endsWith('.tmp')) continue;
      try {
        const st = fs.statSync(path.join(dir, name));
        totalBytes += st.size;
        if (key === 'thumb') thumbCount++;
        else if (key === 'preview') previewCount++;
        else videoCount++;
      } catch {}
    }
  }
  return { thumbCount, previewCount, videoCount, totalBytes };
}

let warmupState = {
  running: false,
  done: 0,
  total: 0,
};

export function getWarmupState() {
  return { ...warmupState };
}

export async function warmupAlbumCovers(coverMediaRows) {
  for (const row of coverMediaRows) {
    try {
      await ensureThumbnail(row);
    } catch {
      // Skip unreadable files without crashing background warmup
    }
  }
}

export async function startGentlePhotoWarmup(allMediaRows) {
  if (warmupState.running) return;
  warmupState = { running: true, done: 0, total: allMediaRows.length };

  // Process gently (1 at a time, yielding immediately whenever user opens a photo)
  for (const row of allMediaRows) {
    while (Date.now() < pauseWarmupUntil) {
      await new Promise((r) => setTimeout(r, 250));
    }
    const outPath = path.join(THUMB_DIR, `${row.id}.webp`);
    if (fs.existsSync(outPath)) {
      warmupState.done++;
      continue;
    }
    try {
      await ensureThumbnail(row);
    } catch {
      // Skip corrupt/unreadable media
    }
    warmupState.done++;
    await new Promise((r) => setTimeout(r, 15));
  }
  warmupState.running = false;
}
