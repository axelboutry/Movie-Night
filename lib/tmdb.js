// Server-side TMDB client. Runs only inside the Vercel functions in /api,
// so the TMDB key (env var TMDB_API_KEY) never reaches the browser.
import { moodSpec, decadeRanges, languages, clashes, TIMES, GENRES } from "../engine.js";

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

// ---------- links straight to the movie ----------
// Exact title pages come from Wikidata, which records many movies' Netflix, Disney+, Apple TV
// (and so on) ids. Properties are found by their English label and their URL format is read
// from Wikidata too, so nothing here needs updating when a service changes its URLs.
const WIKIDATA = process.env.WIKIDATA_API_URL || "https://www.wikidata.org/w/api.php";
const WIKIDATA_LABELS = {
  netflix: ["Netflix ID"],
  prime: ["Amazon Prime Video ID", "Prime Video ID"],
  disney: ["Disney+ movie ID"],
  hulu: ["Hulu movie ID"],
  hbo: ["HBO Max ID", "Max ID"],
  apple: ["Apple TV movie ID"],
  peacock: ["Peacock ID"],
  paramount: ["Paramount+ movie ID"],
};
// Otherwise: search for the title on the service, which opens the app on most phones.
const SEARCH = {
  netflix: (t) => `https://www.netflix.com/search?q=${t}`,
  prime: (t) => `https://www.amazon.com/s?k=${t}&i=instant-video`,
  disney: (t) => `https://www.disneyplus.com/search?q=${t}`,
  hulu: (t) => `https://www.hulu.com/search?q=${t}`,
  apple: (t) => `https://tv.apple.com/search?term=${t}`,
};
// Rent and buy stores, matched by name.
const STORES = [
  [/^apple tv/i, (t) => `https://tv.apple.com/search?term=${t}`],
  [/^amazon/i, (t) => `https://www.amazon.com/s?k=${t}&i=instant-video`],
  [/^google play/i, (t) => `https://play.google.com/store/search?q=${t}&c=movies`],
  [/^youtube/i, (t) => `https://www.youtube.com/results?search_query=${t}+full+movie`],
  [/^(fandango|vudu)/i, (t) => `https://athome.fandango.com/content/browse/search?searchString=${t}`],
  [/^microsoft/i, (t) => `https://www.microsoft.com/en-us/search/shop/movies?q=${t}`],
];

async function wikidata(params) {
  const url = new URL(WIKIDATA);
  for (const [k, v] of Object.entries({ format: "json", ...params })) url.searchParams.set(k, v);
  const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "MovieNight/1.0 (personal movie picker)" } });
  if (!r.ok) throw new Error(`Wikidata answered ${r.status}`);
  return r.json();
}
const claimValue = (entity, pid) => entity?.claims?.[pid]?.find((c) => c.rank !== "deprecated")?.mainsnak?.datavalue?.value;

// { netflix: { pid: "P1874", format: "https://www.netflix.com/title/$1" }, ... }
async function wikidataServices() {
  return cached("wd:props", 7 * 24 * HOUR, async () => {
    const found = {};
    await Promise.all(Object.entries(WIKIDATA_LABELS).map(async ([service, labels]) => {
      for (const label of labels) {
        const { search = [] } = await wikidata({ action: "wbsearchentities", search: label, type: "property", language: "en", limit: "5" });
        const hit = search.find((x) => x.label?.toLowerCase() === label.toLowerCase());
        if (hit) { found[service] = { pid: hit.id }; return; }
      }
    }));
    const pids = Object.values(found).map((x) => x.pid);
    if (!pids.length) return {};
    const { entities = {} } = await wikidata({ action: "wbgetentities", ids: pids.join("|"), props: "claims" });
    for (const [service, x] of Object.entries(found)) {
      const format = claimValue(entities[x.pid], "P1630");
      if (typeof format === "string" && format.startsWith("https://")) x.format = format;
      else delete found[service];
    }
    return found;
  });
}

// A movie's Wikidata item (its claims), fetched once a day.
async function wikidataItem(wikidataId) {
  if (!/^Q\d+$/.test(wikidataId || "")) return null;
  return cached("wd:" + wikidataId, 24 * HOUR, async () => {
    const { entities = {} } = await wikidata({ action: "wbgetentities", ids: wikidataId, props: "claims" });
    return entities[wikidataId] || null;
  });
}

// Exact title pages on each service for one movie, from its Wikidata item.
async function exactLinks(item) {
  if (!item) return {};
  const services = await wikidataServices();
  const links = {};
  for (const [service, { pid, format }] of Object.entries(services)) {
    const id = claimValue(item, pid);
    if (typeof id === "string" && id) links[service] = format.replace("$1", encodeURIComponent(id).replace(/%2F/g, "/"));
  }
  return links;
}

// Critic scores Wikidata records for a movie (P444 "review score", by P447 "review score by").
// rt: Rotten Tomatoes Tomatometer (0-100), mc: Metacritic Metascore (0-100). Null when unknown.
const CRITICS = { rt: "Q105584", mc: "Q150248" };
export function criticScores(item) {
  const out = { rt: null, mc: null };
  const claims = (item?.claims?.P444 || []).filter((c) => c.rank !== "deprecated");
  for (const [key, qid] of Object.entries(CRITICS)) {
    const mine = claims.filter((c) => c.qualifiers?.P447?.some((q) => q.datavalue?.value?.id === qid));
    // The preferred score if one is marked, else the latest added.
    const pick = mine.find((c) => c.rank === "preferred") || mine.at(-1);
    const text = String(pick?.mainsnak?.datavalue?.value ?? "");
    const n = parseFloat(text.split("/")[0].replace(/[^\d.]/g, ""));
    if (text && Number.isFinite(n) && n >= 0 && n <= 100) out[key] = Math.round(n);
  }
  return out;
}
// Critics panned it: under 50% on Rotten Tomatoes or under 45 on Metacritic.
export const panned = (m) => (m.critics?.rt != null && m.critics.rt < 50) || (m.critics?.mc != null && m.critics.mc < 45);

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
export const MIN_RATING = 6.5;
export const MIN_RATING_KIDS = 6;
const list = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);

// Turns the quiz answers into TMDB /discover/movie parameters.
export async function discoverParams(q) {
  const services = list(q.services).filter((s) => PROVIDERS[s]);
  const anywhere = q.anywhere === "1";
  if (!services.length && !anywhere) throw new RangeError("Pick at least one streaming service.");
  const ids = await providerIds();
  const kids = q.kids === "1" || q.kids === "true";
  const mood = moodSpec(q.mood, kids);
  const range = q.range || decadeRanges(list(q.decades))[0];
  const lang = languages(q.lang ? [q.lang] : list(q.langs))[0];
  const time = TIMES.find((t) => t.id === q.time) || TIMES.find((t) => t.id === "any");
  // The mood wins over a skip that contradicts it (Scare me + skip Horror).
  const asked = list(q.skip);
  const clash = clashes(mood, asked);
  const skip = GENRES.filter((g) => asked.includes(g.id) && !clash.includes(g.id));

  const without = new Set([...(mood.avoid || []), ...skip.filter((g) => g.tmdb).map((g) => g.tmdb)]);
  if (kids && !mood.allowHorror) without.add(27);
  const withoutKeywords = await Promise.all(skip.filter((g) => g.keyword).map((g) => keywordId(g.keyword)));

  let withKeywords = [];
  let genres = mood.genres || [];
  // An aisle section (Ghosts, Heist...) narrows the mood by its keywords.
  const sub = (mood.subs || []).find((x) => x.id === q.sub);
  const subKeywords = sub ? (await Promise.all(sub.keywords.map(keywordId))).filter(Boolean) : [];
  if (subKeywords.length) {
    withKeywords = subKeywords;
    if (!mood.genres) genres = mood.fallback || [];
  } else if (mood.keywords) {
    withKeywords = (await Promise.all(mood.keywords.map(keywordId))).filter(Boolean);
    if (!withKeywords.length) genres = mood.fallback || genres;
  }
  const all = (mood.all || []).filter((g) => !without.has(g));
  const any = genres.filter((g) => !without.has(g));

  const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), 500);
  if (q.wall === "new") return newReleasesParams({ services, ids, kids, page });
  return {
    watch_region: REGION,
    // Beyond your services: anything you can stream, rent or buy in the US.
    with_watch_providers: anywhere ? undefined : [...new Set(services.flatMap((s) => ids[s]))].join("|"),
    with_watch_monetization_types: anywhere ? "flatrate|free|ads|rent|buy" : "flatrate",
    with_genres: all.length ? all.join(",") : any.join("|"),
    without_genres: [...without].join(","),
    with_keywords: [...new Set(withKeywords)].join("|"),
    without_keywords: withoutKeywords.filter((k) => k && !withKeywords.includes(k)).join(","),
    "with_runtime.gte": 60,
    "with_runtime.lte": time.max < 999 ? time.max : undefined,
    certification_country: kids ? REGION : undefined,
    "certification.lte": kids ? "PG" : undefined,
    // Leave out badly rated movies (critics' flops are dropped later, see panned()).
    // Plenty of votes means an established movie whose score has settled: brand-new
    // releases start out rated too generously. Fewer people rate foreign and kids' films.
    "vote_average.gte": kids ? MIN_RATING_KIDS : MIN_RATING,
    "vote_count.gte": kids || (lang && lang !== "en") ? 150 : 500,
    with_original_language: lang || undefined,
    include_adult: false,
    include_video: false,
    language: "en-US",
    // Most-rated first rather than trending this week, so hyped new releases don't crowd
    // out everything else. The app starts each search at a random page for variety.
    sort_by: mood.sort || "vote_count.desc",
    // Nothing from the last 3 months: those are on the New releases shelf.
    "primary_release_date.gte": range ? `${range.from}-01-01` : undefined,
    "primary_release_date.lte": settled(range ? `${range.to}-12-31` : null),
    ...(mood.extra || {}),
    page,
  };
}

function settled(date) {
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  return date && date < cutoff ? date : cutoff;
}

// The New Releases wall. TMDB doesn't say when a movie joined a service, so this is
// "came out in the last 9 months, is on your services now, and people rate it well".
function newReleasesParams({ services, ids, kids, page }) {
  const since = new Date(Date.now() - 270 * 864e5).toISOString().slice(0, 10);
  return {
    watch_region: REGION,
    with_watch_providers: [...new Set(services.flatMap((s) => ids[s]))].join("|"),
    with_watch_monetization_types: "flatrate",
    "primary_release_date.gte": since,
    "vote_average.gte": 6.8,
    "vote_count.gte": 80,
    "with_runtime.gte": 60,
    without_genres: kids ? "27" : undefined,
    certification_country: kids ? REGION : undefined,
    "certification.lte": kids ? "PG" : undefined,
    include_adult: false,
    language: "en-US",
    sort_by: "popularity.desc",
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
    lang: m.original_language || null,
  };
}

// Full details for one movie: runtime, US subscription services, trailer, rating.
export async function details(id) {
  id = parseInt(id, 10);
  if (!id) throw new RangeError("Unknown movie.");
  return cached("movie:" + id, 12 * HOUR, async () => {
    const m = await tmdb(`/movie/${id}`, { language: "en-US", append_to_response: "watch/providers,videos,release_dates,external_ids" });
    const item = await wikidataItem(m.external_ids?.wikidata_id).catch(() => null);
    const exact = await exactLinks(item).catch(() => ({}));
    const title = encodeURIComponent(m.title || "");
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
      critics: criticScores(item),
      genres: (m.genres || []).map((g) => g.name),
      genreIds: (m.genres || []).map((g) => g.id),
      overview: m.overview || "",
      cert,
      services,
      // Each logo opens the movie: its exact page when known, else a search on that service,
      // else TMDB's where-to-watch page.
      providers: flat.map((p) => {
        const service = serviceFor(p.provider_name);
        const url = exact[service] || SEARCH[service]?.(title) || us.link || null;
        return { name: p.provider_name, logo: poster(p.logo_path, "w92"), service, url, exact: !!exact[service] };
      })
        .filter((p, i, a) => a.findIndex((x) => x.name === p.name) === i),
      // Rent or buy, for movies that aren't on a subscription you have.
      store: [...(us.rent || []), ...(us.buy || [])].filter((p) => !isChannel(p.provider_name))
        .map((p) => ({ name: p.provider_name, logo: poster(p.logo_path, "w92"), url: STORES.find(([re]) => re.test(p.provider_name))?.[1](title) || us.link || null }))
        .filter((p, i, a) => a.findIndex((x) => x.name === p.name) === i).slice(0, 4),
      watchLink: us.link || null,
      trailer: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
    };
  });
}

const enrich = async (results) => (await Promise.all(results.map((m) => details(m.id).catch(() => null)))).filter((m) => m && !panned(m));
const discoverPage = async (q, slice, page) => {
  const params = await discoverParams({ ...q, ...slice, page });
  return cached("disc:" + JSON.stringify(params), 3 * HOUR, () => tmdb("/discover/movie", params));
};

// Runs a discover query. `full` adds details (runtime, services, trailer) to each movie.
// Decades that aren't next to each other (80s + 2010s) and each chosen language
// (French + Korean) are separate TMDB searches, taken in turns page by page.
export async function discover(q, { full = true } = {}) {
  const ranges = decadeRanges(list(q.decades));
  const langs = languages(list(q.langs));
  const slices = [];
  for (const range of ranges.length ? ranges : [undefined]) {
    for (const lang of langs.length ? langs : [undefined]) slices.push({ range, lang });
  }
  slices.length = Math.min(slices.length, 16); // keeps one page of results to a sane number of TMDB calls
  const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), 500);
  let data, totalPages, totalResults;
  if (slices.length === 1) {
    data = await discoverPage(q, slices[0], page);
    totalPages = Math.min(data.total_pages || 0, 500);
    totalResults = data.total_results || 0;
  } else {
    const firsts = await Promise.all(slices.map((s) => discoverPage(q, s, 1)));
    const pages = firsts.map((f) => Math.min(f.total_pages || 0, 500));
    const order = [];
    for (let n = 1; n <= Math.max(...pages) && order.length < 500; n++) {
      pages.forEach((count, i) => { if (n <= count) order.push([i, n]); });
    }
    totalPages = Math.min(order.length, 500);
    totalResults = firsts.reduce((sum, f) => sum + (f.total_results || 0), 0);
    const slot = order[page - 1];
    data = slot ? (slot[1] === 1 ? firsts[slot[0]] : await discoverPage(q, slices[slot[0]], slot[1])) : { results: [] };
  }
  const base = { page, totalPages, totalResults };
  const results = data.results || [];
  return { ...base, movies: full ? await enrich(results) : results.map(brief) };
}

// "Because you liked…": TMDB's recommendations and similar movies for one title,
// kept to what fits tonight (your services unless you look beyond them, time, skips, kids).
export async function likeThis(q) {
  const id = parseInt(q.id, 10);
  if (!id) throw new RangeError("Unknown movie.");
  const [rec1, rec2, sim] = await Promise.all([
    cached(`rec:${id}:1`, 12 * HOUR, () => tmdb(`/movie/${id}/recommendations`, { language: "en-US", page: 1 })),
    cached(`rec:${id}:2`, 12 * HOUR, () => tmdb(`/movie/${id}/recommendations`, { language: "en-US", page: 2 })).catch(() => ({})),
    cached(`sim:${id}`, 12 * HOUR, () => tmdb(`/movie/${id}/similar`, { language: "en-US", page: 1 })).catch(() => ({})),
  ]);
  const seen = new Set([id]);
  const pool = [...(rec1.results || []), ...(rec2.results || []), ...(sim.results || [])]
    .filter((m) => !seen.has(m.id) && seen.add(m.id) && !m.adult && m.vote_count >= 20);
  const movies = await enrich(pool);

  const services = list(q.services);
  const anywhere = q.anywhere === "1";
  const kids = q.kids === "1" || q.kids === "true";
  const max = (TIMES.find((t) => t.id === q.time) || { max: 999 }).max;
  const skip = GENRES.filter((g) => list(q.skip).includes(g.id) && g.tmdb).map((g) => g.tmdb);
  const ranges = decadeRanges(list(q.decades));
  const langs = languages(list(q.langs));
  const fits = (m) =>
    (anywhere ? m.services.length || m.store.length : m.services.some((s) => services.includes(s))) &&
    (!m.minutes || m.minutes <= max) &&
    !m.genreIds.some((g) => skip.includes(g)) &&
    (m.rating || 0) >= (kids ? MIN_RATING_KIDS : MIN_RATING) &&
    (!kids || (["G", "PG"].includes(m.cert) && !m.genreIds.includes(27))) &&
    (!ranges.length || ranges.some((r) => m.year >= r.from && m.year <= r.to)) &&
    (!langs.length || langs.includes(m.lang));
  const kept = movies.filter(fits);
  return { page: 1, totalPages: 1, totalResults: kept.length, checked: movies.length, movies: kept };
}

export async function search(query) {
  query = String(query || "").trim().slice(0, 100);
  if (!query) return { movies: [] };
  const data = await cached("search:" + query.toLowerCase(), 6 * HOUR, () =>
    tmdb("/search/movie", { query, include_adult: false, language: "en-US", region: REGION, page: 1 }));
  return { movies: (data.results || []).slice(0, 12).map(brief) };
}
