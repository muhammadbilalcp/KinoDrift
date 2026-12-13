// Free, no-API-key metadata adapter powered by Stremio Cinemeta
// Used transparently when the user hasn't configured a TMDB Read Access Token.

const CINEMETA_CATALOG = "https://cinemeta-catalogs.strem.io/top/catalog";
const CINEMETA_V3 = "https://v3-cinemeta.strem.io";
const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";

const ID_MAP_KEY = "streambert_freeIdMap";
const MAX_ID_MAP = 600;

// Standard TMDB genre IDs for common genre names (keeps anime detection working)
const GENRE_IDS = {
  Action: 28,
  Adventure: 12,
  Animation: 16,
  Comedy: 35,
  Crime: 80,
  Documentary: 99,
  Drama: 18,
  Family: 10751,
  Fantasy: 14,
  History: 36,
  Horror: 27,
  Music: 10402,
  Mystery: 9648,
  Romance: 10749,
  "Science Fiction": 878,
  "Sci-Fi": 878,
  Thriller: 53,
  War: 10752,
  Western: 37,
  Biography: 99,
};

// In-memory + localStorage bidirectional map between numeric TMDB IDs and IMDb IDs
let _idMap = null; // { t2i: { "movie:27205": "tt1375666" }, i2t: { "tt1375666": 27205 } }

function getIdMap() {
  if (_idMap) return _idMap;
  try {
    const raw = localStorage.getItem(ID_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.t2i && parsed.i2t) {
      _idMap = parsed;
      return _idMap;
    }
  } catch {}
  _idMap = { t2i: {}, i2t: {} };
  return _idMap;
}

let _flushTimer = null;
function persistIdMap() {
  if (_flushTimer) clearTimeout(_flushTimer);
  _flushTimer = setTimeout(() => {
    _flushTimer = null;
    try {
      const map = getIdMap();
      const tKeys = Object.keys(map.t2i);
      if (tKeys.length > MAX_ID_MAP) {
        for (const k of tKeys.slice(0, tKeys.length - MAX_ID_MAP)) {
          delete map.t2i[k];
        }
      }
      const iKeys = Object.keys(map.i2t);
      if (iKeys.length > MAX_ID_MAP) {
        for (const k of iKeys.slice(0, iKeys.length - MAX_ID_MAP)) {
          delete map.i2t[k];
        }
      }
      localStorage.setItem(ID_MAP_KEY, JSON.stringify(map));
    } catch {}
  }, 400);
}

function rememberIds(mediaType, tmdbId, imdbId) {
  if (!tmdbId || !imdbId || !/^tt\d+$/.test(String(imdbId))) return;
  const kind = mediaType === "tv" || mediaType === "series" ? "tv" : "movie";
  const numId = Number(tmdbId);
  if (!Number.isFinite(numId) || numId <= 0) return;
  const map = getIdMap();
  map.t2i[`${kind}:${numId}`] = imdbId;
  map.i2t[imdbId] = numId;
  persistIdMap();
}

function lookupImdbFromTmdb(mediaType, tmdbId) {
  const kind = mediaType === "tv" || mediaType === "series" ? "tv" : "movie";
  return getIdMap().t2i[`${kind}:${tmdbId}`] || null;
}

function lookupTmdbFromImdb(imdbId) {
  return getIdMap().i2t[imdbId] || null;
}

// Raw Cinemeta meta response cache (so /videos, /credits, /season/:n reuse one fetch)
const _metaCache = new Map(); // "movie:tt1375666" -> { meta, ts }
const _metaPending = new Map();
const META_TTL = 10 * 60 * 1000;

function parseRuntimeMinutes(runtime) {
  if (typeof runtime === "number") return runtime;
  if (!runtime) return 0;
  const m = String(runtime).match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function normalizeDate(released, year, releaseInfo) {
  if (released && typeof released === "string") {
    const iso = released.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  }
  const y = String(year || releaseInfo || "").match(/\d{4}/)?.[0];
  return y ? `${y}-01-01` : "";
}

function mapGenres(meta) {
  const raw = meta.genres || meta.genre || [];
  return raw
    .filter(Boolean)
    .map((name, idx) => ({
      id: GENRE_IDS[name] || 9000 + idx,
      name,
    }));
}

function extractOriginInfo(meta) {
  const country = String(meta.country || "");
  const isJapan = /japan/i.test(country);
  const genres = mapGenres(meta);
  const hasAnimation = genres.some((g) => g.id === 16);
  return {
    origin_country: isJapan ? ["JP"] : country ? [country.slice(0, 2).toUpperCase()] : [],
    original_language: isJapan && hasAnimation ? "ja" : "en",
  };
}

function mapMetaToTmdbItem(meta, mediaType) {
  if (!meta) return null;
  const isTV = mediaType === "tv" || mediaType === "series" || meta.type === "series";
  const mt = isTV ? "tv" : "movie";
  const imdbId = meta.imdb_id || (String(meta.id || "").startsWith("tt") ? meta.id : null);
  const tmdbId = meta.moviedb_id ? Number(meta.moviedb_id) : null;
  if (tmdbId && imdbId) rememberIds(mt, tmdbId, imdbId);

  const id = tmdbId || imdbId || meta.id;
  const genres = mapGenres(meta);
  const dateStr = normalizeDate(meta.released, meta.year, meta.releaseInfo);
  const { origin_country, original_language } = extractOriginInfo(meta);

  const base = {
    id,
    imdb_id: imdbId,
    media_type: mt,
    title: meta.name || "",
    name: meta.name || "",
    overview: meta.description || "",
    poster_path: meta.poster || null,
    backdrop_path: meta.background || meta.poster || null,
    vote_average: meta.imdbRating ? parseFloat(meta.imdbRating) || 0 : 0,
    vote_count: meta.imdbRating ? 100 : 0,
    genres,
    genre_ids: genres.map((g) => g.id),
    origin_country,
    original_language,
    runtime: parseRuntimeMinutes(meta.runtime),
    status: meta.status || "",
    tagline: "",
  };

  if (isTV) {
    base.first_air_date = dateStr;
    if (Array.isArray(meta.videos) && meta.videos.length > 0) {
      const seasonCounts = new Map();
      for (const v of meta.videos) {
        const s = Number(v.season);
        if (!Number.isFinite(s) || s < 0) continue;
        seasonCounts.set(s, (seasonCounts.get(s) || 0) + 1);
      }
      const seasons = [...seasonCounts.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([seasonNum, epCount]) => ({
          id: `${id}_s${seasonNum}`,
          season_number: seasonNum,
          episode_count: epCount,
          name: seasonNum === 0 ? "Specials" : `Season ${seasonNum}`,
        }));
      base.seasons = seasons;
      base.number_of_seasons = seasons.filter((s) => s.season_number > 0).length;
      base.number_of_episodes = meta.videos.filter((v) => Number(v.season) > 0).length;
    } else {
      base.seasons = [];
    }
  } else {
    base.release_date = dateStr;
  }

  return base;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Cinemeta ${res.status}`);
  return res.json();
}

async function resolveImdbViaWikidata(mediaType, tmdbId) {
  if (!/^\d+$/.test(String(tmdbId))) return null;
  const prop = mediaType === "tv" ? "P4983" : "P4947";
  const query = `SELECT ?imdb WHERE { ?item wdt:${prop} "${tmdbId}" . ?item wdt:P345 ?imdb . } LIMIT 1`;
  try {
    const res = await fetch(
      `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(query)}`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    const imdb = data?.results?.bindings?.[0]?.imdb?.value;
    if (imdb && /^tt\d+$/.test(imdb)) {
      rememberIds(mediaType, tmdbId, imdb);
      return imdb;
    }
  } catch {}
  return null;
}

async function resolveImdbId(mediaType, rawId) {
  const str = String(rawId || "");
  if (/^tt\d+$/.test(str)) return str;
  const cached = lookupImdbFromTmdb(mediaType, str);
  if (cached) return cached;
  return resolveImdbViaWikidata(mediaType, str);
}

async function fetchCinemetaMeta(mediaType, rawId) {
  const kind = mediaType === "tv" || mediaType === "series" ? "tv" : "movie";
  const cineType = kind === "tv" ? "series" : "movie";
  const imdbId = await resolveImdbId(kind, rawId);
  if (!imdbId) return null;

  const cacheKey = `${cineType}:${imdbId}`;
  const cached = _metaCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < META_TTL) return cached.meta;
  if (_metaPending.has(cacheKey)) return _metaPending.get(cacheKey);

  const p = fetchJson(`${CINEMETA_V3}/meta/${cineType}/${imdbId}.json`)
    .then((data) => {
      const meta = data?.meta || null;
      if (meta) {
        if (meta.moviedb_id) rememberIds(kind, meta.moviedb_id, imdbId);
        _metaCache.set(cacheKey, { meta, ts: Date.now() });
      }
      return meta;
    })
    .finally(() => _metaPending.delete(cacheKey));

  _metaPending.set(cacheKey, p);
  return p;
}

/**
 * Resolve a numeric TMDB ID from an IMDb ID (used by embed players when a title
 * came from free no-key search). Returns numeric ID directly if already numeric.
 */
export async function resolveTmdbIdFromFreeMeta(mediaType, id) {
  if (!id) return null;
  if (/^\d+$/.test(String(id))) return Number(id);
  if (/^tt\d+$/.test(String(id))) {
    const cached = lookupTmdbFromImdb(id);
    if (cached) return cached;
    const meta = await fetchCinemetaMeta(mediaType, id);
    if (meta?.moviedb_id) return Number(meta.moviedb_id);
  }
  return id;
}

function mapTrailers(meta) {
  if (!meta) return { results: [] };
  const seen = new Set();
  const list = [];
  for (const t of meta.trailers || []) {
    if (t?.source && !seen.has(t.source)) {
      seen.add(t.source);
      list.push({
        id: t.source,
        key: t.source,
        site: "YouTube",
        type: t.type || "Trailer",
        official: true,
        name: "Official Trailer",
      });
    }
  }
  for (const t of meta.trailerStreams || []) {
    if (t?.ytId && !seen.has(t.ytId)) {
      seen.add(t.ytId);
      list.push({
        id: t.ytId,
        key: t.ytId,
        site: "YouTube",
        type: "Trailer",
        official: true,
        name: t.title || "Official Trailer",
      });
    }
  }
  return { results: list };
}

function mapCredits(meta) {
  if (!meta) return { cast: [], crew: [] };
  const cast = (meta.cast || []).map((name, i) => ({
    id: `cast_${i}_${name}`,
    name,
    character: "",
    profile_path: null,
  }));
  const crew = [
    ...(meta.director || []).map((name, i) => ({
      id: `dir_${i}_${name}`,
      name,
      job: "Director",
      department: "Directing",
      profile_path: null,
    })),
    ...(meta.writer || []).map((name, i) => ({
      id: `wri_${i}_${name}`,
      name,
      job: "Writer",
      department: "Writing",
      profile_path: null,
    })),
  ];
  return { cast, crew };
}

function mapSeasonEpisodes(meta, seasonNum) {
  const sNum = Number(seasonNum);
  const videos = (meta?.videos || [])
    .filter((v) => Number(v.season) === sNum)
    .sort((a, b) => Number(a.episode || a.number || 0) - Number(b.episode || b.number || 0));

  return {
    id: `${meta?.id || ""}_s${sNum}`,
    season_number: sNum,
    name: sNum === 0 ? "Specials" : `Season ${sNum}`,
    episodes: videos.map((v, idx) => {
      const epNum = Number(v.episode ?? v.number ?? idx + 1);
      return {
        id: v.id || `${meta?.id}_s${sNum}e${epNum}`,
        episode_number: epNum,
        season_number: sNum,
        name: v.name || v.title || `Episode ${epNum}`,
        overview: v.overview || v.description || "",
        air_date: normalizeDate(v.firstAired || v.released, null, null),
        still_path: v.thumbnail || null,
        vote_average: v.rating ? parseFloat(v.rating) || 0 : 0,
      };
    }),
  };
}

/**
 * Drop-in free fallback for tmdbFetch() when no TMDB API key is configured.
 */
export async function freeMetaFetch(path) {
  const [pathname, queryStr = ""] = path.split("?");
  const params = new URLSearchParams(queryStr);

  // Trending / Top Movies
  if (pathname === "/trending/movie/week") {
    const data = await fetchJson(`${CINEMETA_CATALOG}/movie/top.json`);
    return {
      results: (data.metas || [])
        .map((m) => mapMetaToTmdbItem(m, "movie"))
        .filter(Boolean),
    };
  }

  // Trending / Top TV
  if (pathname === "/trending/tv/week") {
    const data = await fetchJson(`${CINEMETA_CATALOG}/series/top.json`);
    return {
      results: (data.metas || [])
        .map((m) => mapMetaToTmdbItem(m, "tv"))
        .filter(Boolean),
    };
  }

  // Top Rated Movies
  if (pathname === "/movie/top_rated") {
    const data = await fetchJson(`${CINEMETA_V3}/catalog/movie/imdbRating.json`);
    return {
      results: (data.metas || [])
        .map((m) => mapMetaToTmdbItem(m, "movie"))
        .filter(Boolean),
    };
  }

  // Top Rated TV
  if (pathname === "/tv/top_rated") {
    const data = await fetchJson(`${CINEMETA_V3}/catalog/series/imdbRating.json`);
    return {
      results: (data.metas || [])
        .map((m) => mapMetaToTmdbItem(m, "tv"))
        .filter(Boolean),
    };
  }

  // Multi-search (Movies + Series in parallel)
  if (pathname === "/search/multi") {
    const q = (params.get("query") || "").trim();
    if (!q) return { results: [] };
    const encoded = encodeURIComponent(q);
    const [movieRes, tvRes] = await Promise.allSettled([
      fetchJson(`${CINEMETA_V3}/catalog/movie/top/search=${encoded}.json`),
      fetchJson(`${CINEMETA_V3}/catalog/series/top/search=${encoded}.json`),
    ]);
    const movies =
      movieRes.status === "fulfilled"
        ? (movieRes.value.metas || []).map((m) => mapMetaToTmdbItem(m, "movie")).filter(Boolean)
        : [];
    const tv =
      tvRes.status === "fulfilled"
        ? (tvRes.value.metas || []).map((m) => mapMetaToTmdbItem(m, "tv")).filter(Boolean)
        : [];
    const merged = [];
    const max = Math.max(movies.length, tv.length);
    for (let i = 0; i < max; i++) {
      if (movies[i]) merged.push(movies[i]);
      if (tv[i]) merged.push(tv[i]);
    }
    return { results: merged };
  }

  // TV Season episodes: /tv/:id/season/:seasonNum
  const seasonMatch = pathname.match(/^\/tv\/([^/]+)\/season\/(\d+)$/);
  if (seasonMatch) {
    const [, id, seasonNum] = seasonMatch;
    const meta = await fetchCinemetaMeta("tv", id);
    return mapSeasonEpisodes(meta, seasonNum);
  }

  // Videos / Trailers: /(movie|tv)/:id/videos
  const videosMatch = pathname.match(/^\/(movie|tv)\/([^/]+)\/videos$/);
  if (videosMatch) {
    const [, type, id] = videosMatch;
    const meta = await fetchCinemetaMeta(type, id);
    return mapTrailers(meta);
  }

  // Credits: /(movie|tv)/:id/(credits|aggregate_credits)
  const creditsMatch = pathname.match(/^\/(movie|tv)\/([^/]+)\/(credits|aggregate_credits)$/);
  if (creditsMatch) {
    const [, type, id] = creditsMatch;
    const meta = await fetchCinemetaMeta(type, id);
    return mapCredits(meta);
  }

  // External IDs: /(movie|tv)/:id/external_ids
  const extMatch = pathname.match(/^\/(movie|tv)\/([^/]+)\/external_ids$/);
  if (extMatch) {
    const [, type, id] = extMatch;
    const imdbId = await resolveImdbId(type, id);
    return { imdb_id: imdbId || null };
  }

  // Movie / TV details: /(movie|tv)/:id
  const detailMatch = pathname.match(/^\/(movie|tv)\/([^/]+)$/);
  if (detailMatch) {
    const [, type, id] = detailMatch;
    const meta = await fetchCinemetaMeta(type, id);
    if (!meta) throw new Error("Title not found");
    return mapMetaToTmdbItem(meta, type);
  }

  // Non-essential TMDB-only endpoints (ratings, recommendations, similar, collections)
  return { results: [], parts: [] };
}
