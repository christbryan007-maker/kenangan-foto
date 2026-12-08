async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getOverview: () => fetchJson('/api/overview'),
  getRandomMemories: (limit = 24) => fetchJson(`/api/memories/random?limit=${limit}`),
  getAlbums: ({ q = '', year = null, sort = 'desc' } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (year !== null && year !== undefined && year !== '') params.set('year', String(year));
    params.set('sort', sort);
    return fetchJson(`/api/albums?${params.toString()}`);
  },
  getAlbumDetail: (id, type = '') => {
    const qs = type ? `?type=${encodeURIComponent(type)}` : '';
    return fetchJson(`/api/albums/${id}${qs}`);
  },
  setAlbumCover: (albumId, mediaId) =>
    fetchJson(`/api/albums/${albumId}/cover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaId }),
    }),
  saveAlbumNote: (albumId, note) =>
    fetchJson(`/api/albums/${albumId}/note`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note }),
    }),
  getFavorites: () => fetchJson('/api/favorites'),
  toggleFavorite: (mediaId) =>
    fetchJson(`/api/favorites/${mediaId}`, { method: 'POST' }),
  getStatus: () => fetchJson('/api/status'),
  rescan: () => fetchJson('/api/rescan', { method: 'POST' }),
};

export const thumbUrl = (id) => `/api/thumb/${id}`;
export const previewUrl = (id) => `/api/preview/${id}`;
export const videoUrl = (id) => `/api/video/${id}`;
export const originalUrl = (id, download = false) =>
  `/api/original/${id}${download ? '?download=1' : ''}`;

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(val >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export const MONTHS_ID_FULL = [
  '',
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
