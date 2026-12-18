// Server-side TMDB client. Runs only inside the Vercel functions in /api,
// so the TMDB key (env var TMDB_API_KEY) never reaches the browser.
import { moodSpec, TIMES, GENRES } from "../engine.js";

const BASE = process.env.TMDB_BASE_URL || "https://api.themoviedb.org/3";
const IMG = process.env.TMDB_IMAGE_BASE || "https://image.tmdb.org/t/p/";
const REGION = "US";

export class ConfigError extends Error {}

// Small in-memory cache. It lives as long as the function instance stays warm.
const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ms });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return value;
}
const HOUR = 3600e3;

export async function tmdb(path, params = {}) {
  const key = (process.env.TMDB_API_KEY || "").trim();
  if (!key) throw new ConfigError("The TMDB_API_KEY environment variable is not set.");
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const headers = { accept: "application/json" };
  // TMDB gives two kinds of keys: a short "API Key" and a long "Read Access Token". Both work.
  if (key.startsWith("eyJ")) headers.authorization = "Bearer " + key;
  else url.searchParams.set("api_key", key);
  const r = await fetch(url, { headers });
  if (r.status === 401) throw new ConfigError("TMDB rejected the API key. Check TMDB_API_KEY in Vercel.");
  if (!r.ok) throw new Error(`TMDB answered ${r.status} for ${path}`);
  return r.json();
}

// ---------- streaming services ----------
// Matched by name against TMDB's US provider list, so renames (Max -> HBO Max and so on)
// keep working. The ids are a fallback if that list can't be loaded.
const PROVIDERS = {
  netflix: { match: /^netflix/i, ids: [8, 1796] },
  prime: { match: /^amazon prime video/i, ids: [9, 2100] },
  disney: { match: /^disney ?(\+|plus)/i, ids: [337] },
  hulu: { match: /^hulu/i, ids: [15] },
  hbo: { match: /^(hbo max|max)\b/i, ids: [1899, 384] },
  apple: { match: /^apple tv ?(\+|plus)?$/i, ids: [350] },
  peacock: { match: /^peacock/i, ids: [386, 387] },
  paramount: { match: /^paramount ?(\+|plus)/i, ids: [531, 2303, 2616] },
};
const isChannel = (name) => /channel/i.test(name);

export function serviceFor(providerName) {
  if (!providerName || isChannel(providerName)) return null;
  for (const [id, p] of Object.entries(PROVIDERS)) if (p.match.test(providerName)) return id;
  return null;
}

async function providerIds() {
  return cached("providers", 24 * HOUR, async () => {
    const ids = Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, new Set(p.ids)]));
    try {
      const { results = [] } = await tmdb("/watch/providers/movie", { watch_region: REGION, language: "en-US" });
      for (const p of results) {
        const s = serviceFor(p.provider_name);
        // Apple's rental store is also called "Apple TV" (id 2); it never has subscription titles.
        if (s && p.provider_id !== 2) ids[s].add(p.provider_id);
      }
    } catch (e) {
      if (e instanceof ConfigError) throw e;
    }
    return Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, [...v]]));
  });
}

async function keywordId(word) {
  return cached("kw:" + word, 24 * HOUR, async () => {
    const fallback = { superhero: 9715 }[word] || null;
    try {
      const { results = [] } = await tmdb("/search/keyword", { query: word });
      const exact = results.find((k) => k.name.toLowerCase() === word);
      return exact ? exact.id : fallback;
    } catch (e) {
      if (e instanceof ConfigError) throw e;
      return fallback;
    }
  });
}

// ---------- discover ----------
const list = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);

// Turns the quiz answers into TMDB /discover/movie parameters.
export async function discoverParams(q) {
  const services = list(q.services).filter((s) => PROVIDERS[s]);
  if (!services.length) throw new RangeError("Pick at least one streaming service.");
  const ids = await providerIds();
  const kids = q.kids === "1" || q.kids === "true";
  const mood = moodSpec(q.mood, kids);
  const time = TIMES.find((t) => t.id === q.time) || TIMES.find((t) => t.id === "any");
  // The mood wins over a skip that contradicts it (Scare me + skip Horror).
  const skip = GENRES.filter((g) => list(q.skip).includes(g.id) && !(mood.skips || []).includes(g.id));

  const without = new Set([...(mood.avoid || []), ...skip.filter((g) => g.tmdb).map((g) => g.tmdb)]);
  if (kids && !mood.allowHorror) without.add(27);
  const withoutKeywords = await Promise.all(skip.filter((g) => g.keyword).map((g) => keywordId(g.keyword)));

  let withKeywords = [];
  let genres = mood.genres || [];
  if (mood.keywords) {
    withKeywords = (await Promise.all(mood.keywords.map(keywordId))).filter(Boolean);
    if (!withKeywords.length) genres = mood.fallback || genres;
  }
  const all = (mood.all || []).filter((g) => !without.has(g));
  const any = genres.filter((g) => !without.has(g));

  const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), 500);
  return {
    watch_region: REGION,
    with_watch_providers: [...new Set(services.flatMap((s) => ids[s]))].join("|"),
    with_watch_monetization_types: "flatrate",
    with_genres: all.length ? all.join(",") : any.join("|"),
    without_genres: [...without].join(","),
    with_keywords: [...new Set(withKeywords)].join("|"),
    without_keywords: withoutKeywords.filter(Boolean).join(","),
    "with_runtime.gte": 60,
    "with_runtime.lte": time.max < 999 ? time.max : undefined,
    certification_country: kids ? REGION : undefined,
    "certification.lte": kids ? "PG" : undefined,
    "vote_count.gte": kids ? 50 : 150,
    include_adult: false,
    include_video: false,
    language: "en-US",
    sort_by: mood.sort || "popularity.desc",
    ...(mood.extra || {}),
    page,
  };
}

const poster = (path, size = "w500") => (path ? IMG + size + path : null);
const year = (date) => (date ? Number(date.slice(0, 4)) : null);

// The short form used in lists and search results.
export function brief(m) {
  return {
    id: m.id,
    title: m.title,
    year: year(m.release_date),
    poster: poster(m.poster_path, "w342"),
    rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : null,
  };
}

// Full details for one movie: runtime, US subscription services, trailer, rating.
export async function details(id) {
  id = parseInt(id, 10);
  if (!id) throw new RangeError("Unknown movie.");
  return cached("movie:" + id, 12 * HOUR, async () => {
    const m = await tmdb(`/movie/${id}`, { language: "en-US", append_to_response: "watch/providers,videos,release_dates" });
    const us = m["watch/providers"]?.results?.[REGION] || {};
    const flat = [...(us.flatrate || []), ...(us.ads || [])].filter((p) => !isChannel(p.provider_name));
    const services = [...new Set(flat.map((p) => serviceFor(p.provider_name)).filter(Boolean))];
    const vids = (m.videos?.results || []).filter((v) => v.site === "YouTube");
    const trailer = vids.find((v) => v.type === "Trailer" && v.official) || vids.find((v) => v.type === "Trailer") || vids[0];
    const usDates = m.release_dates?.results?.find((r) => r.iso_3166_1 === REGION)?.release_dates || [];
    const cert = usDates.map((d) => d.certification).find(Boolean) || null;
    return {
      ...brief(m),
      poster: poster(m.poster_path),
      backdrop: poster(m.backdrop_path, "w780"),
      minutes: m.runtime || null,
      genres: (m.genres || []).map((g) => g.name),
      overview: m.overview || "",
      cert,
      services,
      providers: flat.map((p) => ({ name: p.provider_name, logo: poster(p.logo_path, "w92"), service: serviceFor(p.provider_name) }))
        .filter((p, i, a) => a.findIndex((x) => x.name === p.name) === i),
      watchLink: us.link || null,
      trailer: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
    };
  });
}

// Runs a discover query. `full` adds details (runtime, services, trailer) to each movie.
export async function discover(q, { full = true } = {}) {
  const params = await discoverParams(q);
  const key = "disc:" + JSON.stringify(params);
  const data = await cached(key, 3 * HOUR, () => tmdb("/discover/movie", params));
  const base = {
    page: data.page,
    totalPages: Math.min(data.total_pages || 0, 500),
    totalResults: data.total_results || 0,
  };
  if (!full) return { ...base, movies: (data.results || []).map(brief) };
  const movies = await Promise.all((data.results || []).map((m) => details(m.id).catch(() => null)));
  return { ...base, movies: movies.filter(Boolean) };
}

export async function search(query) {
  query = String(query || "").trim().slice(0, 100);
  if (!query) return { movies: [] };
  const data = await cached("search:" + query.toLowerCase(), 6 * HOUR, () =>
    tmdb("/search/movie", { query, include_adult: false, language: "en-US", region: REGION, page: 1 }));
  return { movies: (data.results || []).slice(0, 12).map(brief) };
}
