import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Pause,
  Play,
  Share2,
  X,
} from 'lucide-react';
import { formatBytes, originalUrl, previewUrl, thumbUrl, videoUrl } from '../api.js';

export default function Lightbox({
  items,
  startIndex,
  autoSlideshow = false,
  inAlbumId = null,
  onClose,
  onToggleFavorite,
  onSetCover,
  onOpenAlbum,
}) {
  const [index, setIndex] = useState(startIndex);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [slideshow, setSlideshow] = useState(autoSlideshow);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragX, setDragX] = useState(0);
  const [toast, setToast] = useState('');
  const [sharing, setSharing] = useState(false);
  const [videoLoading, setVideoLoading] = useState(false);
  const [hdLoaded, setHdLoaded] = useState(false);

  const touchRef = useRef({
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startDist: 0,
    startScale: 1,
    pinching: false,
    swiping: false,
    moved: false,
    lastTapAt: 0,
  });

  const item = items[index];

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2200);
  }, []);

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setDragX(0);
  }, []);

  const goNext = useCallback(() => {
    resetZoom();
    setIndex((i) => (i + 1 < items.length ? i + 1 : 0));
  }, [items.length, resetZoom]);

  const goPrev = useCallback(() => {
    resetZoom();
    setIndex((i) => (i - 1 >= 0 ? i - 1 : items.length - 1));
  }, [items.length, resetZoom]);

  // Lock body scroll while lightbox is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Preload neighbor images ONLY after the current photo finishes loading,
  // so tapping a photo never competes with prev/next generation on the server
  useEffect(() => {
    if (!hdLoaded) return;
    const neighbors = [items[index + 1], items[index - 1]].filter(
      (n) => n && n.media_type === 'photo'
    );
    const t = setTimeout(() => {
      neighbors.forEach((n) => {
        const img = new Image();
        img.src = previewUrl(n.id);
      });
    }, 120);
    return () => clearTimeout(t);
  }, [hdLoaded, index, items]);

  // Reset video loading & HD fade indicator when changing item
  useEffect(() => {
    setVideoLoading(item?.media_type === 'video');
    setHdLoaded(false);
  }, [item?.id, item?.media_type]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setSlideshow((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, goNext, goPrev]);

  // Slideshow timer (pauses on video items so videos can be watched)
  useEffect(() => {
    if (!slideshow || !item || item.media_type === 'video') return;
    const t = setInterval(() => {
      goNext();
    }, 3800);
    return () => clearInterval(t);
  }, [slideshow, item, goNext]);

  if (!item) return null;

  const getTouchDist = (touches) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e) => {
    if (item.media_type === 'video') return;
    const t = touchRef.current;
    t.moved = false;
    if (e.touches.length === 2) {
      t.pinching = true;
      t.swiping = false;
      t.startDist = getTouchDist(e.touches);
      t.startScale = scale;
      return;
    }
    if (e.touches.length === 1) {
      t.pinching = false;
      t.startX = e.touches[0].clientX;
      t.startY = e.touches[0].clientY;
      t.lastX = t.startX;
      t.lastY = t.startY;
      t.swiping = scale <= 1.02;
    }
  };

  const handleTouchMove = (e) => {
    if (item.media_type === 'video') return;
    const t = touchRef.current;
    if (t.pinching && e.touches.length === 2) {
      const dist = getTouchDist(e.touches);
      const nextScale = Math.min(4, Math.max(1, (t.startScale * dist) / Math.max(1, t.startDist)));
      setScale(nextScale);
      if (nextScale <= 1.02) setOffset({ x: 0, y: 0 });
      t.moved = true;
      return;
    }
    if (e.touches.length === 1) {
      const cx = e.touches[0].clientX;
      const cy = e.touches[0].clientY;
      const dx = cx - t.startX;
      const dy = cy - t.startY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) t.moved = true;

      if (scale > 1.02) {
        const stepX = cx - t.lastX;
        const stepY = cy - t.lastY;
        t.lastX = cx;
        t.lastY = cy;
        setOffset((prev) => ({
          x: Math.max(-280 * scale, Math.min(280 * scale, prev.x + stepX)),
          y: Math.max(-280 * scale, Math.min(280 * scale, prev.y + stepY)),
        }));
      } else if (t.swiping && Math.abs(dx) > Math.abs(dy)) {
        setDragX(dx);
      }
    }
  };

  const handleTouchEnd = () => {
    if (item.media_type === 'video') return;
    const t = touchRef.current;
    if (t.pinching) {
      t.pinching = false;
      if (scale < 1.08) resetZoom();
      return;
    }

    if (t.swiping && Math.abs(dragX) > 65) {
      if (dragX < 0) goNext();
      else goPrev();
      setDragX(0);
      return;
    }
    setDragX(0);

    if (!t.moved) {
      const now = Date.now();
      if (now - t.lastTapAt < 280) {
        t.lastTapAt = 0;
        if (scale > 1.1) {
          resetZoom();
        } else {
          setScale(2.4);
          setOffset({ x: 0, y: 0 });
        }
      } else {
        t.lastTapAt = now;
        setTimeout(() => {
          if (touchRef.current.lastTapAt === now) {
            setChromeVisible((v) => !v);
          }
        }, 280);
      }
    }
  };

  const handleShareOrSave = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      // On iPhone Safari (HTTPS via Tailscale), navigator.share with a File opens the native iOS Share Sheet ("Save Image" / "Save Video")
      if (
        item.media_type === 'photo' &&
        navigator.share &&
        navigator.canShare &&
        item.size_bytes < 25 * 1024 * 1024
      ) {
        const resp = await fetch(originalUrl(item.id));
        const blob = await resp.blob();
        const file = new File([blob], item.filename, { type: blob.type || item.mime_type });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: item.album_title || 'Kenangan',
          });
          setSharing(false);
          return;
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        setSharing(false);
        return;
      }
    }

    // Fallback: direct download link
    const a = document.createElement('a');
    a.href = originalUrl(item.id, true);
    a.download = item.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Mengunduh file asli…');
    setSharing(false);
  };

  const handleSetCoverClick = async () => {
    if (!inAlbumId || !onSetCover) return;
    await onSetCover(inAlbumId, item.id);
    showToast('Cover album diperbarui');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white select-none">
      {/* Top chrome */}
      <div
        className={`pt-safe absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-4 pb-6 transition-opacity duration-200 ${
          chromeVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur-md active:scale-95 transition"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-sm font-semibold text-white">
            {item.album_title || 'Kenangan'}
          </p>
          <p className="truncate text-[11px] text-white/70">
            {item.album_date ? `${item.album_date} · ` : ''}
            {index + 1} / {items.length} · {formatBytes(item.size_bytes)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleShareOrSave}
          aria-label="Simpan atau Bagikan"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur-md active:scale-95 transition"
        >
          {typeof navigator !== 'undefined' && navigator.share ? (
            <Share2 className="h-4.5 w-4.5" />
          ) : (
            <Download className="h-4.5 w-4.5" />
          )}
        </button>
      </div>

      {/* Main stage */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={() => {
          if (item.media_type === 'photo' && window.matchMedia('(pointer: fine)').matches) {
            setChromeVisible((v) => !v);
          }
        }}
      >
        {/* Desktop / iPad side arrows */}
        {items.length > 1 && chromeVisible && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Sebelumnya"
              className="hidden sm:flex absolute left-4 z-20 h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md hover:bg-white/25 transition"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Berikutnya"
              className="hidden sm:flex absolute right-4 z-20 h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md hover:bg-white/25 transition"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}

        {item.media_type === 'video' ? (
          <div
            className="relative flex h-full w-full items-center justify-center px-2"
            onClick={(e) => e.stopPropagation()}
          >
            {videoLoading && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/40">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-amber-400" />
                <span className="text-xs text-white/80">Menyiapkan video…</span>
              </div>
            )}
            <video
              key={item.id}
              src={videoUrl(item.id)}
              poster={thumbUrl(item.id)}
              controls
              playsInline
              autoPlay
              onCanPlay={() => setVideoLoading(false)}
              onError={() => setVideoLoading(false)}
              className="max-h-[82vh] max-w-full rounded-lg bg-black shadow-2xl"
            />
          </div>
        ) : (
          <div
            style={{
              transform: `translate3d(${offset.x + dragX}px, ${offset.y}px, 0) scale(${scale})`,
              transition: dragX !== 0 ? 'none' : 'transform 160ms ease-out',
            }}
            className="relative flex h-full w-full items-center justify-center will-change-transform"
          >
            {!hdLoaded && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-amber-400" />
              </div>
            )}
            <img
              key={item.id}
              src={previewUrl(item.id)}
              alt={item.filename}
              decoding="async"
              fetchPriority="high"
              draggable={false}
              onLoad={() => setHdLoaded(true)}
              className="relative max-h-full max-w-full object-contain"
            />
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-24 z-30 -translate-x-1/2 rounded-full bg-white/90 px-4 py-1.5 text-xs font-semibold text-black shadow-lg">
          {toast}
        </div>
      )}

      {/* Bottom action bar */}
      <div
        className={`pb-safe absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 pt-8 transition-opacity duration-200 ${
          chromeVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto flex max-w-md items-center justify-around rounded-2xl bg-white/12 px-3 py-2 backdrop-blur-xl">
          <button
            type="button"
            onClick={() => onToggleFavorite(item.id)}
            className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium active:scale-95 transition"
          >
            <Heart
              className={`h-5 w-5 transition ${
                item.is_favorite ? 'fill-rose-500 text-rose-500 scale-110' : 'text-white'
              }`}
            />
            <span className="text-white/85">{item.is_favorite ? 'Difavoritkan' : 'Favorit'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSlideshow((s) => !s)}
            className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium active:scale-95 transition"
          >
            {slideshow ? (
              <Pause className="h-5 w-5 text-amber-400" />
            ) : (
              <Play className="h-5 w-5 text-white" />
            )}
            <span className={slideshow ? 'text-amber-300' : 'text-white/85'}>
              {slideshow ? 'Jeda' : 'Slideshow'}
            </span>
          </button>

          {inAlbumId ? (
            <button
              type="button"
              onClick={handleSetCoverClick}
              className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium active:scale-95 transition"
            >
              <ImageIcon className="h-5 w-5 text-white" />
              <span className="text-white/85">Jadi Cover</span>
            </button>
          ) : (
            onOpenAlbum && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAlbum(item.album_id);
                }}
                className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium active:scale-95 transition"
              >
                <FolderOpen className="h-5 w-5 text-white" />
                <span className="text-white/85">Buka Album</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={handleShareOrSave}
            disabled={sharing}
            className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium active:scale-95 transition disabled:opacity-50"
          >
            <Download className="h-5 w-5 text-white" />
            <span className="text-white/85">{sharing ? 'Memuat…' : 'Simpan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
