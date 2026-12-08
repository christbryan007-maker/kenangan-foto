import React, { useEffect, useRef, useState } from 'react';
import { Heart, Play } from 'lucide-react';
import { thumbUrl } from '../api.js';

const PAGE_SIZE = 36;

export default function MediaGrid({ items, onSelect, showAlbumBadge = false }) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [items]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= items.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(items.length, prev + PAGE_SIZE));
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, items.length]);

  const slice = items.slice(0, visibleCount);

  return (
    <div>
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-[3px] sm:gap-1.5">
        {slice.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(idx)}
            className="group relative aspect-square overflow-hidden bg-[var(--surface-2)] sm:rounded-lg focus:outline-none active:scale-[0.98] transition-transform"
          >
            <img
              src={thumbUrl(item.id)}
              alt={item.album_title || item.filename}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />

            {item.media_type === 'video' && (
              <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                <Play className="h-2.5 w-2.5 fill-white" />
                <span>Video</span>
              </div>
            )}

            {item.is_favorite === 1 && (
              <div className="absolute top-1.5 right-1.5 rounded-full bg-black/45 p-1 backdrop-blur-sm">
                <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
              </div>
            )}

            {showAlbumBadge && item.album_date && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-1.5 pb-1 pt-5 text-left">
                <p className="truncate text-[10px] font-medium text-white/95 leading-tight">
                  {item.album_date}
                </p>
              </div>
            )}
          </button>
        ))}
      </div>

      {visibleCount < items.length && (
        <div ref={sentinelRef} className="flex justify-center py-8">
          <span className="text-xs text-[var(--text-muted)]">
            Memuat foto lainnya ({visibleCount} / {items.length})…
          </span>
        </div>
      )}
    </div>
  );
}
