import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Film,
  FolderHeart,
  HardDrive,
  Heart,
  Images,
  Info,
  NotebookPen,
  Play,
  RefreshCw,
  Search,
  Shuffle,
  Smartphone,
  Sparkles,
  SunMoon,
  X,
} from 'lucide-react';
import { api, formatBytes, MONTHS_ID_FULL, thumbUrl } from './api.js';
import MediaGrid from './components/MediaGrid.jsx';
import Lightbox from './components/Lightbox.jsx';

function AlbumCard({ album, onClick, compact = false }) {
  return (
    <button
      type="button"
      onClick={() => onClick(album.id)}
      className={`group relative overflow-hidden rounded-2xl bg-[var(--surface)] text-left shadow-sm ring-1 ring-[var(--border)] active:scale-[0.98] transition-transform ${
        compact ? 'w-44 shrink-0 sm:w-52' : 'w-full'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-[var(--surface-2)]">
        {album.cover_media_id ? (
          <img
            src={thumbUrl(album.cover_media_id)}
            alt={album.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
            <Images className="h-8 w-8 opacity-40" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
        <div className="absolute left-2.5 top-2.5 rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
          {album.date_label}
        </div>
        <div className="absolute inset-x-0 bottom-0 p-3">
          <h3 className="line-clamp-2 text-[14px] font-semibold leading-snug text-white drop-shadow">
            {album.title}
          </h3>
          <p className="mt-0.5 flex items-center gap-2 text-[11px] text-white/80">
            <span>{album.photo_count} foto</span>
            {album.video_count > 0 && (
              <span className="inline-flex items-center gap-0.5">
                · <Film className="h-3 w-3" /> {album.video_count}
              </span>
            )}
          </p>
        </div>
      </div>
    </button>
  );
}

export default function App() {
  const [tab, setTab] = useState('home'); // 'home' | 'albums' | 'favorites' | 'info'
  const [theme, setTheme] = useState(() => localStorage.getItem('kenangan_theme') || 'auto');

  // Data states
  const [overview, setOverview] = useState(null);
  const [albums, setAlbums] = useState([]);
  const [albumsLoading, setAlbumsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState(null); // null = all, 0 = no-year, number = year
  const [albumSort, setAlbumSort] = useState('desc');

  // Active album detail
  const [activeAlbumId, setActiveAlbumId] = useState(null);
  const [albumDetail, setAlbumDetail] = useState(null);
  const [albumMediaFilter, setAlbumMediaFilter] = useState('');
  const [albumLoading, setAlbumLoading] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Favorites & Status
  const [favorites, setFavorites] = useState([]);
  const [status, setStatus] = useState(null);
  const [rescanning, setRescanning] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState('');

  // Random hero index
  const [heroIdx, setHeroIdx] = useState(0);
  const [shuffling, setShuffling] = useState(false);

  // Lightbox state
  const [lightbox, setLightbox] = useState(null);
  // { items, startIndex, autoSlideshow, inAlbumId }

  // Apply theme
  useEffect(() => {
    localStorage.setItem('kenangan_theme', theme);
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      root.classList.toggle('dark', dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  // Initial overview load
  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getOverview();
      setOverview(data);
    } catch (err) {
      console.error('Overview load error:', err);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Load albums whenever filter/search/sort changes or albums tab opens
  const loadAlbums = useCallback(async () => {
    setAlbumsLoading(true);
    try {
      const data = await api.getAlbums({
        q: searchQuery,
        year: yearFilter,
        sort: albumSort,
      });
      setAlbums(data.albums);
    } catch (err) {
      console.error('Albums load error:', err);
    } finally {
      setAlbumsLoading(false);
    }
  }, [searchQuery, yearFilter, albumSort]);

  useEffect(() => {
    const t = setTimeout(loadAlbums, searchQuery ? 160 : 0);
    return () => clearTimeout(t);
  }, [loadAlbums, searchQuery]);

  // Load favorites when tab opens
  const loadFavorites = useCallback(async () => {
    try {
      const data = await api.getFavorites();
      setFavorites(data.items);
    } catch (err) {
      console.error('Favorites load error:', err);
    }
  }, []);

  useEffect(() => {
    if (tab === 'favorites') loadFavorites();
  }, [tab, loadFavorites]);

  // Load server status when Info tab opens
  const loadStatus = useCallback(async () => {
    try {
      const data = await api.getStatus();
      setStatus(data);
    } catch (err) {
      console.error('Status load error:', err);
    }
  }, []);

  useEffect(() => {
    if (tab === 'info') loadStatus();
  }, [tab, loadStatus]);

  // Load active album detail
  const openAlbum = useCallback(async (id, typeFilter = '') => {
    setActiveAlbumId(id);
    setAlbumMediaFilter(typeFilter);
    setAlbumLoading(true);
    setEditingNote(false);
    try {
      const data = await api.getAlbumDetail(id, typeFilter);
      setAlbumDetail(data);
      setNoteDraft(data.album.note || '');
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (err) {
      console.error('Album detail error:', err);
    } finally {
      setAlbumLoading(false);
    }
  }, []);

  const handleFilterAlbumMedia = async (nextFilter) => {
    if (!activeAlbumId) return;
    setAlbumMediaFilter(nextFilter);
    const data = await api.getAlbumDetail(activeAlbumId, nextFilter);
    setAlbumDetail(data);
  };

  const handleSaveNote = async () => {
    if (!activeAlbumId) return;
    setSavingNote(true);
    try {
      await api.saveAlbumNote(activeAlbumId, noteDraft.trim());
      setAlbumDetail((prev) =>
        prev ? { ...prev, album: { ...prev.album, note: noteDraft.trim() } } : prev
      );
      setEditingNote(false);
    } finally {
      setSavingNote(false);
    }
  };

  // Toggle favorite and keep all visible lists in sync
  const handleToggleFavorite = useCallback(async (mediaId) => {
    const res = await api.toggleFavorite(mediaId);
    const nextVal = res.is_favorite;

    const patchList = (list) =>
      list.map((m) => (m.id === mediaId ? { ...m, is_favorite: nextVal } : m));

    setAlbumDetail((prev) =>
      prev ? { ...prev, items: patchList(prev.items) } : prev
    );
    setOverview((prev) =>
      prev
        ? {
            ...prev,
            randomMemories: patchList(prev.randomMemories),
            stats: {
              ...prev.stats,
              favoriteCount: Math.max(0, prev.stats.favoriteCount + (nextVal ? 1 : -1)),
            },
          }
        : prev
    );
    setLightbox((prev) =>
      prev ? { ...prev, items: patchList(prev.items) } : prev
    );
    if (nextVal === 0) {
      setFavorites((prev) => prev.filter((m) => m.id !== mediaId));
    } else {
      loadFavorites();
    }
  }, [loadFavorites]);

  const handleSetCover = useCallback(async (albumId, mediaId) => {
    await api.setAlbumCover(albumId, mediaId);
    setAlbumDetail((prev) =>
      prev && prev.album.id === albumId
        ? { ...prev, album: { ...prev.album, cover_media_id: mediaId } }
        : prev
    );
    setAlbums((prev) =>
      prev.map((a) => (a.id === albumId ? { ...a, cover_media_id: mediaId } : a))
    );
  }, []);

  const handleShuffleMemories = async () => {
    setShuffling(true);
    try {
      const [randRes, ov] = await Promise.all([
        api.getRandomMemories(18),
        api.getOverview(),
      ]);
      setOverview({ ...ov, randomMemories: randRes.items });
      setHeroIdx(0);
    } finally {
      setShuffling(false);
    }
  };

  const handleRescan = async () => {
    setRescanning(true);
    try {
      await api.rescan();
      await Promise.all([loadStatus(), loadOverview(), loadAlbums()]);
    } finally {
      setRescanning(false);
    }
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(text);
      setTimeout(() => setCopiedUrl(''), 2000);
    } catch {}
  };

  const jumpToYear = (year) => {
    setActiveAlbumId(null);
    setYearFilter(year);
    setSearchQuery('');
    setTab('albums');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Group albums by year for the Albums tab when browsing all
  const groupedAlbums = useMemo(() => {
    if (searchQuery || yearFilter !== null) return null;
    const map = new Map();
    for (const alb of albums) {
      const key = alb.year ? String(alb.year) : 'Koleksi Lain';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(alb);
    }
    return [...map.entries()];
  }, [albums, searchQuery, yearFilter]);

  const heroAlbum = overview?.heroAlbums?.[heroIdx % Math.max(1, overview?.heroAlbums?.length || 1)];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* ─── ALBUM DETAIL OVERLAY VIEW ─── */}
      {activeAlbumId !== null ? (
        <div className="min-h-screen pb-tabbar animate-fade-in">
          <header className="glass-bar pt-safe sticky top-0 z-30 border-b border-[var(--border)] px-3 pb-3">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveAlbumId(null);
                  setAlbumDetail(null);
                }}
                className="flex items-center gap-1 rounded-full py-1.5 pl-1 pr-3 text-sm font-semibold text-[var(--accent)] active:opacity-70"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>Kembali</span>
              </button>

              <div className="min-w-0 flex-1 text-center">
                <h1 className="truncate text-[15px] font-semibold">
                  {albumDetail?.album?.title || 'Memuat…'}
                </h1>
                {albumDetail?.album && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {albumDetail.album.date_label} · {albumDetail.album.photo_count} foto
                    {albumDetail.album.video_count > 0
                      ? ` · ${albumDetail.album.video_count} video`
                      : ''}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!albumDetail?.items?.length}
                onClick={() =>
                  albumDetail?.items?.length &&
                  setLightbox({
                    items: albumDetail.items,
                    startIndex: 0,
                    autoSlideshow: true,
                    inAlbumId: albumDetail.album.id,
                  })
                }
                className="flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] active:scale-95 transition disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Putar</span>
              </button>
            </div>
          </header>

          <main className="mx-auto max-w-6xl px-0 sm:px-4 pt-3">
            {/* Album Note + Filter Row */}
            {albumDetail?.album && (
              <div className="mb-3 space-y-2.5 px-3 sm:px-0">
                {editingNote ? (
                  <div className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--border)]">
                    <textarea
                      rows={3}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Tulis cerita atau catatan kenangan untuk album ini…"
                      className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
                    />
                    <div className="mt-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(false);
                          setNoteDraft(albumDetail.album.note || '');
                        }}
                        className="rounded-full px-3 py-1 text-xs font-medium text-[var(--text-muted)]"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={savingNote}
                        onClick={handleSaveNote}
                        className="rounded-full bg-[var(--accent)] px-4 py-1 text-xs font-semibold text-white active:scale-95"
                      >
                        {savingNote ? 'Menyimpan…' : 'Simpan'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingNote(true)}
                    className="flex w-full items-start gap-2 rounded-2xl bg-[var(--surface)] px-3.5 py-2.5 text-left ring-1 ring-[var(--border)] active:opacity-80"
                  >
                    <NotebookPen className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                    <span className="text-xs leading-relaxed text-[var(--text-muted)]">
                      {albumDetail.album.note
                        ? albumDetail.album.note
                        : 'Tambah catatan kenangan untuk album ini…'}
                    </span>
                  </button>
                )}

                {albumDetail.album.photo_count > 0 && albumDetail.album.video_count > 0 && (
                  <div className="inline-flex rounded-xl bg-[var(--surface-2)] p-1 text-xs font-semibold">
                    {[
                      ['', `Semua (${albumDetail.album.photo_count + albumDetail.album.video_count})`],
                      ['photo', `Foto (${albumDetail.album.photo_count})`],
                      ['video', `Video (${albumDetail.album.video_count})`],
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleFilterAlbumMedia(val)}
                        className={`rounded-lg px-3 py-1.5 transition ${
                          albumMediaFilter === val
                            ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {albumLoading ? (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-[3px] sm:gap-1.5">
                {Array.from({ length: 18 }).map((_, i) => (
                  <div key={i} className="aspect-square animate-pulse bg-[var(--surface-2)] sm:rounded-lg" />
                ))}
              </div>
            ) : (
              <MediaGrid
                items={albumDetail?.items || []}
                onSelect={(idx) =>
                  setLightbox({
                    items: albumDetail.items,
                    startIndex: idx,
                    autoSlideshow: false,
                    inAlbumId: albumDetail.album.id,
                  })
                }
              />
            )}
          </main>
        </div>
      ) : (
        /* ─── MAIN TABS ─── */
        <main className="mx-auto max-w-6xl pb-tabbar">
          {/* ─── TAB 1: KENANGAN (HOME) ─── */}
          {tab === 'home' && (
            <div className="space-y-7 px-4 pt-safe animate-fade-in">
              <div className="flex items-end justify-between pt-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                    Arsip Keluarga
                  </p>
                  <h1 className="font-editorial text-3xl font-bold tracking-tight sm:text-4xl">
                    Kenangan
                  </h1>
                </div>
                {overview?.stats && (
                  <div className="text-right text-xs text-[var(--text-muted)]">
                    <p className="font-semibold text-[var(--text)]">
                      {overview.stats.minYear} – {overview.stats.maxYear}
                    </p>
                    <p>{overview.stats.albumCount} album</p>
                  </div>
                )}
              </div>

              {/* Hero Memory Card */}
              {heroAlbum ? (
                <section className="relative overflow-hidden rounded-[28px] bg-[var(--surface-2)] shadow-xl ring-1 ring-[var(--border)]">
                  <div
                    onClick={() => openAlbum(heroAlbum.id)}
                    className="relative aspect-[4/5] sm:aspect-[16/9] max-h-[520px] w-full cursor-pointer"
                  >
                    <img
                      src={thumbUrl(heroAlbum.cover_media_id)}
                      alt={heroAlbum.title}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" />

                    <div className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-amber-300 backdrop-blur-md">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Kenangan Pilihan</span>
                    </div>

                    <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                      <p className="text-xs font-semibold uppercase tracking-widest text-amber-300/95">
                        {heroAlbum.date_label}
                      </p>
                      <h2 className="font-editorial mt-1 text-2xl font-bold leading-tight text-white sm:text-4xl">
                        {heroAlbum.title}
                      </h2>
                      <p className="mt-1 text-xs text-white/80">
                        {heroAlbum.photo_count} foto
                        {heroAlbum.video_count > 0 ? ` · ${heroAlbum.video_count} video` : ''}
                      </p>

                      <div
                        className="mt-4 flex flex-wrap items-center gap-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openAlbum(heroAlbum.id)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black shadow active:scale-95 transition"
                        >
                          <Images className="h-3.5 w-3.5" />
                          <span>Buka Album</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            overview?.randomMemories?.length &&
                            setLightbox({
                              items: overview.randomMemories,
                              startIndex: 0,
                              autoSlideshow: true,
                              inAlbumId: null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md active:scale-95 transition"
                        >
                          <Play className="h-3.5 w-3.5 fill-white" />
                          <span>Slideshow Acak</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setHeroIdx((i) => i + 1)}
                          aria-label="Ganti pilihan"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/18 text-white backdrop-blur-md active:scale-95 transition"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <div className="aspect-[4/5] sm:aspect-[16/9] max-h-[520px] w-full animate-pulse rounded-[28px] bg-[var(--surface-2)]" />
              )}

              {/* Year Timeline Pills */}
              {overview?.years?.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h2 className="text-[15px] font-bold">Loncat ke Tahun</h2>
                    <button
                      type="button"
                      onClick={() => jumpToYear(null)}
                      className="text-xs font-semibold text-[var(--accent)]"
                    >
                      Lihat semua
                    </button>
                  </div>
                  <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                    {overview.years.map((y) => (
                      <button
                        key={y.year}
                        type="button"
                        onClick={() => jumpToYear(y.year)}
                        className="shrink-0 rounded-2xl bg-[var(--surface)] px-4 py-2.5 text-left ring-1 ring-[var(--border)] active:scale-95 transition"
                      >
                        <p className="text-sm font-bold leading-none">{y.year}</p>
                        <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                          {y.albumCount} album
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* This Month in Past Years */}
              {overview?.thisMonthAlbums?.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="text-[15px] font-bold">
                      Bulan {MONTHS_ID_FULL[overview.currentMonth]} di Tahun-Tahun Lalu
                    </h2>
                  </div>
                  <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
                    {overview.thisMonthAlbums.map((alb) => (
                      <AlbumCard key={alb.id} album={alb} onClick={openAlbum} compact />
                    ))}
                  </div>
                </section>
              )}

              {/* Random Memories Mosaic */}
              {overview?.randomMemories?.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h2 className="text-[15px] font-bold">Kenangan Acak</h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Cuplikan momen lintas tahun 2003–2026
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleShuffleMemories}
                      disabled={shuffling}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold ring-1 ring-[var(--border)] active:scale-95 transition"
                    >
                      <Shuffle className={`h-3.5 w-3.5 text-[var(--accent)] ${shuffling ? 'animate-spin' : ''}`} />
                      <span>Acak Lagi</span>
                    </button>
                  </div>
                  <div className="-mx-4 sm:mx-0">
                    <MediaGrid
                      items={overview.randomMemories}
                      showAlbumBadge
                      onSelect={(idx) =>
                        setLightbox({
                          items: overview.randomMemories,
                          startIndex: idx,
                          autoSlideshow: false,
                          inAlbumId: null,
                        })
                      }
                    />
                  </div>
                </section>
              )}

              {/* Latest Albums */}
              {overview?.latestAlbums?.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[15px] font-bold">Album Terbaru</h2>
                    <button
                      type="button"
                      onClick={() => jumpToYear(null)}
                      className="text-xs font-semibold text-[var(--accent)]"
                    >
                      Semua ({overview.stats.albumCount})
                    </button>
                  </div>
                  <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
                    {overview.latestAlbums.map((alb) => (
                      <AlbumCard key={alb.id} album={alb} onClick={openAlbum} compact />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ─── TAB 2: ALBUMS ─── */}
          {tab === 'albums' && (
            <div className="animate-fade-in">
              <header className="glass-bar pt-safe sticky top-0 z-30 border-b border-[var(--border)] px-4 pb-3">
                <div className="flex items-center justify-between pt-1">
                  <h1 className="font-editorial text-2xl font-bold">Album</h1>
                  <button
                    type="button"
                    onClick={() => setAlbumSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold ring-1 ring-[var(--border)] active:scale-95"
                  >
                    <ArrowDownUp className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>{albumSort === 'desc' ? 'Terbaru' : 'Terlama'}</span>
                  </button>
                </div>

                {/* Search Input */}
                <div className="relative mt-2.5">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari bryan, bali, imlek, 2008…"
                    className="w-full rounded-xl bg-[var(--surface-2)] py-2.5 pl-10 pr-9 text-sm outline-none placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-[var(--accent)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Year Filter Chips */}
                {overview?.years && (
                  <div className="no-scrollbar -mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4">
                    <button
                      type="button"
                      onClick={() => setYearFilter(null)}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                        yearFilter === null
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                      }`}
                    >
                      Semua
                    </button>
                    {overview.years.map((y) => (
                      <button
                        key={y.year}
                        type="button"
                        onClick={() => setYearFilter(y.year)}
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                          yearFilter === y.year
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                        }`}
                      >
                        {y.year}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setYearFilter(0)}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                        yearFilter === 0
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                      }`}
                    >
                      Lainnya
                    </button>
                  </div>
                )}
              </header>

              <div className="px-4 pt-4">
                {albumsLoading && albums.length === 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="aspect-square animate-pulse rounded-2xl bg-[var(--surface-2)]" />
                    ))}
                  </div>
                ) : albums.length === 0 ? (
                  <div className="py-20 text-center">
                    <p className="text-sm font-semibold">Tidak ada album yang cocok</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Coba kata kunci lain atau pilih "Semua" tahun.
                    </p>
                  </div>
                ) : groupedAlbums ? (
                  <div className="space-y-7">
                    {groupedAlbums.map(([yearLabel, group]) => (
                      <section key={yearLabel}>
                        <div className="mb-3 flex items-baseline justify-between">
                          <h2 className="font-editorial text-xl font-bold">{yearLabel}</h2>
                          <span className="text-xs text-[var(--text-muted)]">
                            {group.length} album
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                          {group.map((alb) => (
                            <AlbumCard key={alb.id} album={alb} onClick={openAlbum} />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <div>
                    <p className="mb-3 text-xs text-[var(--text-muted)]">
                      Menampilkan {albums.length} album
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {albums.map((alb) => (
                        <AlbumCard key={alb.id} album={alb} onClick={openAlbum} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─── TAB 3: FAVORITES ─── */}
          {tab === 'favorites' && (
            <div className="animate-fade-in">
              <header className="glass-bar pt-safe sticky top-0 z-30 border-b border-[var(--border)] px-4 pb-3">
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <h1 className="font-editorial text-2xl font-bold">Favorit</h1>
                    <p className="text-xs text-[var(--text-muted)]">
                      {favorites.length} momen tersimpan
                    </p>
                  </div>
                  {favorites.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          items: favorites,
                          startIndex: 0,
                          autoSlideshow: true,
                          inAlbumId: null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white active:scale-95"
                    >
                      <Play className="h-3.5 w-3.5 fill-white" />
                      <span>Slideshow</span>
                    </button>
                  )}
                </div>
              </header>

              <div className="pt-3 sm:px-4">
                {favorites.length === 0 ? (
                  <div className="mx-auto max-w-sm px-6 py-24 text-center">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Heart className="h-7 w-7" />
                    </div>
                    <h2 className="text-base font-bold">Belum ada favorit</h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      Ketuk ikon hati saat melihat foto atau video kenangan — semuanya akan terkumpul rapi di sini dan sinkron antara iPhone & iPad.
                    </p>
                  </div>
                ) : (
                  <MediaGrid
                    items={favorites}
                    showAlbumBadge
                    onSelect={(idx) =>
                      setLightbox({
                        items: favorites,
                        startIndex: idx,
                        autoSlideshow: false,
                        inAlbumId: null,
                      })
                    }
                  />
                )}
              </div>
            </div>
          )}

          {/* ─── TAB 4: INFO & KONEKSI ─── */}
          {tab === 'info' && (
            <div className="space-y-5 px-4 pt-safe animate-fade-in">
              <div className="pt-2">
                <h1 className="font-editorial text-2xl font-bold">Info & Koneksi</h1>
                <p className="text-xs text-[var(--text-muted)]">
                  Server lokal read-only dari {status?.photoRoot || 'D:\\foto'}
                </p>
              </div>

              {/* Theme Switcher */}
              <section className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold">
                  <SunMoon className="h-4 w-4 text-[var(--accent)]" />
                  <span>Tema Tampilan</span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-2)] p-1 text-xs font-semibold">
                  {[
                    ['auto', 'Otomatis'],
                    ['light', 'Terang'],
                    ['dark', 'Gelap'],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTheme(val)}
                      className={`rounded-lg py-2 transition ${
                        theme === val
                          ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </section>

              {/* iPhone & iPad Connection */}
              <section className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold">
                  <Smartphone className="h-4 w-4 text-[var(--accent)]" />
                  <span>Buka di iPhone & iPad</span>
                </div>

                <div className="space-y-2.5 text-xs">
                  {status?.network?.tailscaleHttpsUrl && (
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="font-semibold text-[var(--accent)]">
                        Tailscale HTTPS (Rekomendasi — bisa dari luar rumah)
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <code className="truncate text-[12px] font-medium">
                          {status.network.tailscaleHttpsUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(status.network.tailscaleHttpsUrl)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[var(--border)]"
                        >
                          {copiedUrl === status.network.tailscaleHttpsUrl ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Salin</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {status?.network?.tailscaleUrl && (
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="font-semibold">Tailscale IP Langsung</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <code className="truncate text-[12px]">{status.network.tailscaleUrl}</code>
                        <button
                          type="button"
                          onClick={() => copyText(status.network.tailscaleUrl)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[var(--border)]"
                        >
                          {copiedUrl === status.network.tailscaleUrl ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Salin</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {status?.network?.lanUrl && (
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="font-semibold">Wi-Fi Rumah (LAN)</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <code className="truncate text-[12px]">{status.network.lanUrl}</code>
                        <button
                          type="button"
                          onClick={() => copyText(status.network.lanUrl)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[var(--border)]"
                        >
                          {copiedUrl === status.network.lanUrl ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Salin</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <ol className="list-decimal space-y-1 pl-4 pt-1 leading-relaxed text-[var(--text-muted)]">
                    <li>Pastikan Tailscale aktif di iPhone / iPad.</li>
                    <li>Buka alamat Tailscale HTTPS di Safari.</li>
                    <li>
                      Ketuk tombol <strong>Share</strong> lalu pilih{' '}
                      <strong>Add to Home Screen</strong> agar tampil fullscreen seperti aplikasi iOS.
                    </li>
                  </ol>
                </div>
              </section>

              {/* Stats & Rescan */}
              <section className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <HardDrive className="h-4 w-4 text-[var(--accent)]" />
                    <span>Koleksi & Performa</span>
                  </div>
                  <button
                    type="button"
                    disabled={rescanning}
                    onClick={handleRescan}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] active:scale-95 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? 'animate-spin' : ''}`} />
                    <span>{rescanning ? 'Memindai…' : 'Scan Ulang'}</span>
                  </button>
                </div>

                {status ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="text-[var(--text-muted)]">Album</p>
                      <p className="mt-0.5 text-lg font-bold">{status.totals.albumCount}</p>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="text-[var(--text-muted)]">Foto & Video</p>
                      <p className="mt-0.5 text-lg font-bold">
                        {(status.totals.photoCount + status.totals.videoCount).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="text-[var(--text-muted)]">Ukuran Koleksi</p>
                      <p className="mt-0.5 text-lg font-bold">
                        {formatBytes(status.totals.totalBytes)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-2)] p-3">
                      <p className="text-[var(--text-muted)]">RAM Server / Cache</p>
                      <p className="mt-0.5 text-lg font-bold">
                        {status.memoryMb} MB
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        Cache: {formatBytes(status.cache.totalBytes)}
                        {status.warmup?.running
                          ? ` · Menyiapkan ${status.warmup.done.toLocaleString('id-ID')}/${status.warmup.total.toLocaleString('id-ID')}`
                          : ''}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="h-20 animate-pulse rounded-xl bg-[var(--surface-2)]" />
                )}
              </section>
            </div>
          )}
        </main>
      )}

      {/* ─── FLOATING iOS BOTTOM TAB BAR ─── */}
      <nav className="glass-bar pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] px-3 pt-2">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {[
            { id: 'home', label: 'Kenangan', Icon: Sparkles },
            { id: 'albums', label: 'Album', Icon: FolderHeart },
            { id: 'favorites', label: 'Favorit', Icon: Heart },
            { id: 'info', label: 'Info', Icon: Info },
          ].map(({ id, label, Icon }) => {
            const active = tab === id && activeAlbumId === null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveAlbumId(null);
                  setAlbumDetail(null);
                  setTab(id);
                  window.scrollTo({ top: 0, behavior: 'instant' });
                }}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition active:scale-95 ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <Icon className={`h-5 w-5 ${active && id === 'favorites' ? 'fill-current' : ''}`} />
                <span className="text-[10px] font-semibold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ─── FULLSCREEN LIGHTBOX ─── */}
      {lightbox && (
        <Lightbox
          items={lightbox.items}
          startIndex={lightbox.startIndex}
          autoSlideshow={lightbox.autoSlideshow}
          inAlbumId={lightbox.inAlbumId}
          onClose={() => setLightbox(null)}
          onToggleFavorite={handleToggleFavorite}
          onSetCover={handleSetCover}
          onOpenAlbum={(albumId) => openAlbum(albumId)}
        />
      )}
    </div>
  );
}
