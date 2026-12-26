// Server-side TMDB client. Runs only inside the Vercel functions in /api,
// so the TMDB key (env var TMDB_API_KEY) never reaches the browser.
import { decadeRanges, languages, lengthRanges, MOODS, PICKS, GENRES, RUNTIME, suits } from "../engine.js";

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
// Leave out badly rated titles. TMDB scores run high, so 6.5 already drops most flops;
// kids' films score a bit lower and TV shows a bit higher.
export const MIN_RATING = 6.5;
export const MIN_RATING_KIDS = 6;
export const MIN_RATING_TV = 7;
const KIDS_MOVIE = ["G", "PG"];
const KIDS_TV = ["TV-Y", "TV-Y7", "TV-G", "TV-PG"];
// Fine for kids: rated for them in the US, and never rated higher. A movie can have several
// US ratings (theaters, streaming, an unrated cut); "NR" says nothing either way.
function kidSafe(ratings, tv) {
  const rated = ratings.filter((c) => c && c !== "NR");
  return rated.length > 0 && rated.every((c) => (tv ? KIDS_TV : KIDS_MOVIE).includes(c));
}
// "Scare me" with kids watching: family movies with ghosts, monsters and Halloween fun.
const SPOOKY = ["halloween", "ghost", "monster", "witch", "haunted house", "vampire", "werewolf", "skeleton"];

const list = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);
const num = (v, lo, hi, fallback) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : fallback;
};
const genreOf = (p, tv) => (tv ? p.tv : p.tmdb);
const keywordsOf = (p, tv) => p.keywords || (p.keyword ? [p.keyword] : tv && p.tvKeyword ? [p.tvKeyword] : []);
const resolve = async (words) => (await Promise.all(words.map(keywordId))).filter(Boolean);

// What to include and leave out tonight, from the query.
export function picksFrom(q) {
  const known = new Set(PICKS.map((p) => p.id));
  const mood = MOODS.find((m) => m.id === q.mood);
  const want = (mood ? (q.type === "tv" && mood.wantTv) || mood.want : list(q.want)).filter((id) => known.has(id));
  const no = list(q.skip).filter((id) => known.has(id) && !want.includes(id));
  return { want, no, match: q.match === "all" ? "all" : "any" };
}

// Turns the choices into TMDB /discover/movie (or /discover/tv) parameters.
// Included genres match any (A|B) or all (A,B); themes are keyword groups, which narrow
// the genres; anything left out is NOT.
export async function discoverParams(q) {
  const tv = q.type === "tv";
  const services = list(q.services).filter((s) => PROVIDERS[s]);
  const anywhere = q.anywhere === "1";
  if (!services.length && !anywhere) throw new RangeError("Pick at least one streaming service.");
  const ids = await providerIds();
  const kids = q.kids === "1" || q.kids === "true";
  const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), 500);
  if (q.wall === "new") return newReleasesParams({ services, ids, kids, page });

  const { want, no, match } = picksFrom(q);
  const range = q.range || decadeRanges(list(q.decades))[0];
  const lang = languages(q.lang ? [q.lang] : list(q.langs))[0];
  const foreign = lang && lang !== "en";
  const length = q.length || lengthRanges(list(q.lengths))[0];
  const rmin = num(length ? length.from : q.rmin, RUNTIME.min, RUNTIME.max, RUNTIME.min);
  const rmax = num(length ? Math.min(length.to, RUNTIME.max) : q.rmax, rmin, RUNTIME.max, RUNTIME.max);

  const spooky = kids && want.includes("horror");
  const wanted = PICKS.filter((p) => want.includes(p.id) && !(spooky && p.id === "horror"));
  const unwanted = PICKS.filter((p) => no.includes(p.id));
  const genres = [...new Set(wanted.map((p) => genreOf(p, tv)).filter(Boolean))];
  const groups = (await Promise.all(wanted.filter((p) => !genreOf(p, tv)).map((p) => resolve(keywordsOf(p, tv))))).filter((g) => g.length);
  if (spooky) groups.push(await resolve(SPOOKY));
  const withKeywords = match === "all" ? groups.map((g) => g[0]) : [...new Set(groups.flat())];

  const without = new Set(unwanted.map((p) => genreOf(p, tv)).filter(Boolean));
  if (kids && !spooky && !tv) without.add(27);
  for (const g of genres) without.delete(g); // Action and Adventure share one TV genre
  const withoutKeywords = (await resolve(unwanted.filter((p) => !genreOf(p, tv)).flatMap((p) => keywordsOf(p, tv))))
    .filter((k) => !withKeywords.includes(k));

  let withGenres = genres.join(match === "all" ? "," : "|");
  if (spooky && !genres.length) withGenres = tv ? "10762|10751|16" : "10751|16|14";
  const date = tv ? "first_air_date" : "primary_release_date";
  return {
    watch_region: REGION,
    // Beyond your services: anything you can stream, rent or buy in the US.
    with_watch_providers: anywhere ? undefined : [...new Set(services.flatMap((s) => ids[s]))].join("|"),
    with_watch_monetization_types: anywhere ? "flatrate|free|ads|rent|buy" : "flatrate",
    with_genres: withGenres,
    without_genres: [...without].join(","),
    with_keywords: withKeywords.join(match === "all" ? "," : "|"),
    without_keywords: [...new Set(withoutKeywords)].join(","),
    // Runtime is per movie; a show's episodes are left alone.
    "with_runtime.gte": tv ? undefined : rmin,
    "with_runtime.lte": !tv && rmax < RUNTIME.max ? rmax : undefined,
    certification_country: kids ? REGION : undefined,
    "certification.lte": kids && !tv ? "PG" : undefined,
    certification: kids && tv ? KIDS_TV.join("|") : undefined,
    // Leave out badly rated titles (critics' flops are dropped later, see panned()).
    // Plenty of votes means an established title whose score has settled: brand-new
    // releases start out rated too generously. Fewer people rate shows, foreign and kids' films.
    "vote_average.gte": tv ? MIN_RATING_TV : kids ? MIN_RATING_KIDS : MIN_RATING,
    "vote_count.gte": tv ? (kids || foreign ? 30 : 100) : kids || foreign ? 150 : 500,
    with_original_language: lang || undefined,
    include_adult: false,
    include_video: tv ? undefined : false,
    language: "en-US",
    // Most-rated first rather than trending this week, so hyped new releases don't crowd
    // out everything else. The app starts each search at a random page for variety.
    sort_by: "vote_count.desc",
    // Nothing from the last 3 months: those are on the New releases shelf.
    [`${date}.gte`]: range ? `${range.from}-01-01` : undefined,
    [`${date}.lte`]: settled(range ? `${range.to}-12-31` : null),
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
// TV shows get negative ids so they never collide with movies on your lists.
export function brief(m, kind = "movie") {
  const tv = kind === "tv";
  return {
    id: tv ? -m.id : m.id,
    kind,
    title: m.title || m.name,
    year: year(m.release_date || m.first_air_date),
    poster: poster(m.poster_path, "w342"),
    rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : null,
    lang: m.original_language || null,
    ...(m.genre_ids ? { genreIds: m.genre_ids } : {}),
  };
}

// A few short reviews from TMDB members, to get a feel for a title.
// Reviews worth reading: a 1/10 rant on a show most people love says more
// about the reviewer than the show. Keep reviews whose score sits within
// 2.5 points of the title's average, closest first; unscored ones come last.
export function reviewsOf(reviews, average) {
  const clean = (t) => String(t).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#>]+/g, "").replace(/\s+/g, " ").trim();
  const cut = (t, n = 300) => (t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n)) + "…");
  const score = (r) => (typeof r.author_details?.rating === "number" ? r.author_details.rating : null);
  const gap = (r) => (score(r) == null || !average ? 99 : Math.abs(score(r) - average));
  return (reviews?.results || [])
    .filter((r) => r.content && (score(r) == null || !average || gap(r) <= 2.5))
    .sort((a, b) => gap(a) - gap(b))
    .slice(0, 3).map((r) => ({
    author: r.author_details?.username || r.author || "A viewer",
    rating: typeof r.author_details?.rating === "number" ? r.author_details.rating : null,
    text: cut(clean(r.content)),
    url: r.url || null,
  }));
}

// Full details for one title: runtime, US subscription services, trailer, rating, reviews.
// A negative id is a TV show.
export async function details(id) {
  id = parseInt(id, 10);
  if (!id) throw new RangeError("Unknown movie.");
  const tv = id < 0;
  return cached("title:" + id, 12 * HOUR, async () => {
    const m = await tmdb(tv ? `/tv/${-id}` : `/movie/${id}`, { language: "en-US",
      append_to_response: `watch/providers,videos,${tv ? "content_ratings" : "release_dates"},external_ids,reviews,${tv ? "aggregate_credits" : "credits"}` });
    const item = await wikidataItem(m.external_ids?.wikidata_id).catch(() => null);
    const exact = await exactLinks(item).catch(() => ({}));
    const title = encodeURIComponent(m.title || m.name || "");
    const us = m["watch/providers"]?.results?.[REGION] || {};
    const flat = [...(us.flatrate || []), ...(us.ads || [])].filter((p) => !isChannel(p.provider_name));
    const services = [...new Set(flat.map((p) => serviceFor(p.provider_name)).filter(Boolean))];
    const vids = (m.videos?.results || []).filter((v) => v.site === "YouTube");
    const trailer = vids.find((v) => v.type === "Trailer" && v.official) || vids.find((v) => v.type === "Trailer") || vids[0];
    const usDates = m.release_dates?.results?.find((r) => r.iso_3166_1 === REGION)?.release_dates || [];
    const ratings = tv ? (m.content_ratings?.results || []).filter((r) => r.iso_3166_1 === REGION).map((r) => r.rating)
      : usDates.map((d) => d.certification);
    // For a show, the cast of every season, not just the latest.
    const cast = ((tv ? m.aggregate_credits : m.credits)?.cast || []).slice(0, 6);
    const directors = tv ? m.created_by || [] : (m.credits?.crew || []).filter((p) => p.job === "Director");
    return {
      ...brief(m, tv ? "tv" : "movie"),
      poster: poster(m.poster_path),
      backdrop: poster(m.backdrop_path, "w780"),
      // For a show: the length of an episode, and how many seasons.
      minutes: (tv ? m.episode_run_time?.[0] || m.last_episode_to_air?.runtime : m.runtime) || null,
      seasons: tv ? m.number_of_seasons || null : null,
      critics: criticScores(item),
      reviews: reviewsOf(m.reviews, m.vote_average),
      // Letterboxd is films only; it opens the film's page from its TMDB id.
      letterboxd: tv ? null : `https://letterboxd.com/tmdb/${id}/`,
      genres: (m.genres || []).map((g) => g.name),
      genreIds: (m.genres || []).map((g) => g.id),
      overview: m.overview || "",
      directors: directors.map((p) => p.name),
      directorIds: directors.map((p) => p.id), // same order as directors
      cast: cast.map((p) => p.name),
      castIds: cast.map((p) => p.id), // same order as cast
      cert: ratings.find(Boolean) || null,
      kidSafe: kidSafe(ratings, tv),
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

// Length for shows, in seasons: any of "1", "2-4" and "5+". TMDB can't search by it, so it is checked here.
function seasonsFit(m, q) {
  const spans = list(q.seasons).map((s) => /^(\d+)(?:-(\d+)|(\+))?$/.exec(s)).filter(Boolean);
  if (!spans.length || m.kind !== "tv") return true;
  return spans.some(([, lo, hi, up]) => m.seasons >= +lo && m.seasons <= (up ? Infinity : +(hi || lo)));
}

// Full details for a page of discover results, without critics' flops. With kids
// watching, each title's own US ratings are checked too: TMDB's filter lets a movie through
// when any one of its US releases fits, and counts "NR" as below G, so R-rated movies slip in.
const enrich = async (results, kids) => (await Promise.all(results.map((r) => details(r.kind === "tv" ? -r.id : r.id).catch(() => null))))
  .filter((m) => m && !panned(m) && !(kids && !m.kidSafe));
const discoverPage = async (q, slice, page) => {
  const params = await discoverParams({ ...q, ...slice, page });
  const data = await cached(`disc:${slice.type}:` + JSON.stringify(params), 3 * HOUR, () => tmdb(`/discover/${slice.type}`, params));
  // Scary with kids is spooky instead, and has its own search (see SPOOKY).
  const spooky = q.mood === "scary" && (q.kids === "1" || q.kids === "true");
  const results = (data.results || []).filter((r) => spooky || suits(q.mood, r.genre_ids, slice.type === "tv"));
  return { ...data, results: results.map((r) => ({ ...r, kind: slice.type })) };
};

// Runs a discover query. `full` adds details (runtime, services, trailer, reviews) to each title.
// Movies and shows, decades or lengths that aren't next to each other (80s + 2010s) and each
// chosen language are separate TMDB searches, taken in turns page by page.
export async function discover(q, { full = true } = {}) {
  const types = q.wall === "new" || !["tv", "both"].includes(q.kind) ? ["movie"] : q.kind === "both" ? ["movie", "tv"] : ["tv"];
  const ranges = decadeRanges(list(q.decades));
  const langs = languages(list(q.langs));
  const lengths = lengthRanges(list(q.lengths));
  const slices = [];
  for (const type of types) {
    for (const range of ranges.length ? ranges : [undefined]) {
      for (const lang of langs.length ? langs : [undefined]) {
        for (const length of type === "movie" && lengths.length ? lengths : [undefined]) slices.push({ type, range, lang, length });
      }
    }
  }
  slices.length = Math.min(slices.length, 24); // keeps one page of results to a sane number of TMDB calls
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
  const kids = q.kids === "1" || q.kids === "true";
  // The New releases wall shows its posters straight away, so with kids it needs the ratings check.
  full ||= kids && q.wall === "new";
  return { ...base, movies: full ? (await enrich(results, kids)).filter((m) => seasonsFit(m, q)) : results.map((r) => brief(r, r.kind)) };
}

// ---------- the New Releases wall ----------
// One shelf per genre. Each movie stands on one shelf only: the most telling of its genres
// first (nearly everything counts as a drama), and otherwise whichever shelf is emptier.
const SHELVES = [
  { name: "Action", genres: [28] },
  { name: "Comedy", genres: [35] },
  { name: "Horror", genres: [27] },
  { name: "Family", genres: [10751, 16] },
  { name: "Thrillers", genres: [53, 80, 9648] },
  { name: "Sci-fi and fantasy", genres: [878, 14] },
  { name: "Romance", genres: [10749] },
  { name: "Drama", genres: [18, 36, 10752, 10402] },
];
export function shelve(movies, max = 12) {
  const shelves = SHELVES.map((s) => ({ ...s, movies: [] }));
  const by = (name) => shelves.find((s) => s.name === name);
  for (const m of movies) {
    const fits = shelves.filter((s) => s.movies.length < max && s.genres.some((g) => m.genreIds?.includes(g)));
    // Animation for grown-ups isn't family viewing.
    const grown = m.genreIds?.includes(16) && !m.genreIds.includes(10751);
    const open = fits.filter((s) => s.name !== "Family" || !grown);
    const pick = [by("Horror"), by("Family")].find((s) => open.includes(s)) || open.sort((a, b) => a.movies.length - b.movies.length)[0];
    pick?.movies.push(m);
  }
  return shelves.filter((s) => s.movies.length).map(({ name, movies }) => ({ name, movies }));
}
export async function newShelves(q) {
  const page = (n) => discover({ services: q.services, wall: "new", page: n }, { full: false });
  const first = await page(1);
  const rest = await Promise.all([2, 3, 4, 5].filter((n) => n <= first.totalPages).map(page));
  const seen = new Set();
  const movies = [first, ...rest].flatMap((p) => p.movies).filter((m) => m.poster && !seen.has(m.id) && seen.add(m.id));
  return { shelves: shelve(movies) };
}

// "Show me movies like this": TMDB's recommendations and similar titles for one movie or show,
// kept to what fits tonight (your services unless you look beyond them, time, skips, kids).
export async function likeThis(q) {
  const id = parseInt(q.id, 10);
  if (!id) throw new RangeError("Unknown movie.");
  const tv = id < 0;
  const path = tv ? `/tv/${-id}` : `/movie/${id}`;
  const [rec1, rec2, sim] = await Promise.all([
    cached(`rec:${id}:1`, 12 * HOUR, () => tmdb(`${path}/recommendations`, { language: "en-US", page: 1 })),
    cached(`rec:${id}:2`, 12 * HOUR, () => tmdb(`${path}/recommendations`, { language: "en-US", page: 2 })).catch(() => ({})),
    cached(`sim:${id}`, 12 * HOUR, () => tmdb(`${path}/similar`, { language: "en-US", page: 1 })).catch(() => ({})),
  ]);
  const seen = new Set([Math.abs(id)]);
  const pool = [...(rec1.results || []), ...(rec2.results || []), ...(sim.results || [])]
    .filter((m) => !seen.has(m.id) && seen.add(m.id) && !m.adult && m.vote_count >= 20)
    .map((m) => ({ ...m, kind: tv ? "tv" : "movie" }));
  const kids = q.kids === "1" || q.kids === "true";
  const movies = await enrich(pool, kids);

  const services = list(q.services);
  const anywhere = q.anywhere === "1";
  const rmin = num(q.rmin, RUNTIME.min, RUNTIME.max, RUNTIME.min);
  const rmax = num(q.rmax, rmin, RUNTIME.max, RUNTIME.max);
  const { no } = picksFrom(q);
  const skip = GENRES.filter((g) => no.includes(g.id)).map((g) => genreOf(g, tv)).filter(Boolean);
  const ranges = decadeRanges(list(q.decades));
  const langs = languages(list(q.langs));
  const lengths = lengthRanges(list(q.lengths));
  const floor = tv ? MIN_RATING_TV : kids ? MIN_RATING_KIDS : MIN_RATING;
  const fits = (m) =>
    (anywhere ? m.services.length || m.store.length : m.services.some((s) => services.includes(s))) &&
    (tv || !m.minutes || (m.minutes >= rmin && (rmax >= RUNTIME.max || m.minutes <= rmax))) &&
    !m.genreIds.some((g) => skip.includes(g)) &&
    (m.rating || 0) >= floor &&
    (!kids || tv || !m.genreIds.includes(27)) &&
    seasonsFit(m, q) &&
    (tv || !lengths.length || !m.minutes || lengths.some((r) => m.minutes >= r.from && m.minutes <= r.to)) &&
    (!ranges.length || ranges.some((r) => m.year >= r.from && m.year <= r.to)) &&
    (!langs.length || langs.includes(m.lang));
  const kept = movies.filter(fits);
  return { page: 1, totalPages: 1, totalResults: kept.length, checked: movies.length, movies: kept };
}

// Title search. Movies and shows are never searched together.
export async function search(query, kind = "movie") {
  const type = kind === "tv" ? "tv" : "movie";
  query = String(query || "").trim().slice(0, 100);
  if (!query) return { movies: [] };
  const data = await cached(`search:${type}:` + query.toLowerCase(), 6 * HOUR, () =>
    tmdb(`/search/${type}`, { query, include_adult: false, language: "en-US", region: REGION, page: 1 }));
  return { movies: (data.results || []).slice(0, 12).map((m) => brief(m, type)) };
}

// TMDB's search doesn't forgive typos, so the page checks what you type against the titles and
// people it is most likely to be: the most-rated movies or shows, or the most popular people.
// Comes in parts of 1,000. Each row is [id, name, year or role, picture].
const PART = 50; // TMDB pages of 20
export async function names(q) {
  const kind = ["tv", "people"].includes(q.kind) ? q.kind : "movie";
  const part = num(q.part, 1, 3, 1);
  return cached(`names:${kind}:${part}`, 24 * HOUR, async () => {
    const pages = Array.from({ length: PART }, (_, i) => (part - 1) * PART + i + 1);
    const path = kind === "people" ? "/person/popular" : `/discover/${kind}`;
    const params = kind === "people" ? { language: "en-US" } : { language: "en-US", include_adult: false, sort_by: "vote_count.desc" };
    const found = await inTurns(pages, 10, (page) => tmdb(path, { ...params, page }).then((d) => d.results || []));
    const rows = kind === "people"
      ? found.flat().filter((p) => !p.adult && p.profile_path && DEPARTMENTS[p.known_for_department]).map((p) => [p.id, p.name, DEPARTMENTS[p.known_for_department], p.profile_path])
      : found.flat().filter((m) => m.poster_path).map((m) => brief(m, kind)).map((m) => [m.id, m.title, m.year, m.poster]);
    const seen = new Set();
    return {
      pictures: IMG + (kind === "people" ? "w185" : "w342"),
      names: rows.filter(([id]) => !seen.has(id) && seen.add(id)).map(([id, name, what, picture]) => [id, name, what, picture.slice(picture.lastIndexOf("/"))]),
    };
  });
}
const DEPARTMENTS = { Acting: "actor", Directing: "director" };
// Runs `work` on each item, a few at a time, so TMDB isn't flooded.
async function inTurns(items, atOnce, work) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (next < items.length) { const i = next++; out[i] = await work(items[i]); }
  }));
  return out;
}

// Actors and directors by name. Only people with a photo and a title to their name, so a movie title
// doesn't bring up strangers who happen to share it.
export async function searchPeople(query) {
  query = String(query || "").trim().slice(0, 100);
  if (!query) return { people: [] };
  const data = await cached("people:" + query.toLowerCase(), 6 * HOUR, () =>
    tmdb("/search/person", { query, include_adult: false, language: "en-US", page: 1 }));
  const people = (data.results || [])
    .filter((p) => DEPARTMENTS[p.known_for_department] && p.profile_path && (p.known_for || []).length)
    .slice(0, 3)
    .map((p) => ({ id: p.id, name: p.name, photo: poster(p.profile_path, "w185"), role: DEPARTMENTS[p.known_for_department] }));
  return { people };
}

// An actor or director and their best-known `movies` and `shows`, acted in or directed, highest
// rated first. Movies and shows are never mixed. `on` lists your services each one streams on.
const ESTABLISHED = { movie: 100, tv: 50 };
export function topRated(credits, kind, max) {
  const seen = new Set();
  const known = credits
    .filter((m) => !m.adult && (m.release_date || m.first_air_date) && m.vote_count >= 20 && !seen.has(m.id) && seen.add(m.id))
    .sort((a, b) => b.vote_count - a.vote_count)
    .slice(0, max);
  // A high score from a handful of people is often a fluke, so those wait behind the rest.
  const few = (m) => m.vote_count < ESTABLISHED[kind];
  return known.sort((a, b) => few(a) - few(b) || b.vote_average - a.vote_average);
}
export async function person(q) {
  const id = parseInt(q.id, 10);
  if (!(id > 0)) throw new RangeError("Unknown person.");
  const services = list(q.services).filter((s) => PROVIDERS[s]);
  const p = await cached("person:" + id, 12 * HOUR, () => tmdb(`/person/${id}`, { language: "en-US", append_to_response: "movie_credits,tv_credits" }));
  // Playing a part, not appearing as themselves in a documentary, talk show or awards night,
  // and more than a guest spot on a show.
  const part = (m) => !/^(self|himself|herself|themselves)\b/i.test(m.character || "");
  const regular = (m) => (m.episode_count ?? 99) >= 3 && !(m.genre_ids || []).some((g) => [10763, 10767].includes(g));
  const made = (m) => ["Director", "Creator"].includes(m.job);
  const both = (credits) => [...(credits?.cast || []).filter(part), ...(credits?.crew || []).filter(made)];
  const add = (titles, kind) => inTurns(titles, 10, async (m) => ({ ...brief(m, kind), on: await streamsOn(m.id, kind, services) }));
  const [movies, shows] = await Promise.all([
    add(topRated(both(p.movie_credits), "movie", 40), "movie"),
    add(topRated(both(p.tv_credits).filter((m) => made(m) || regular(m)), "tv", 20), "tv"),
  ]);
  return { id, name: p.name, photo: poster(p.profile_path, "w185"), movies, shows };
}
async function streamsOn(id, kind, services) {
  if (!services.length) return [];
  const us = await cached(`on:${kind}:${id}`, 12 * HOUR, async () => (await tmdb(`/${kind}/${id}/watch/providers`)).results?.[REGION] || {}).catch(() => ({}));
  const on = new Set([...(us.flatrate || []), ...(us.ads || [])].map((x) => serviceFor(x.provider_name)));
  return services.filter((s) => on.has(s));
}
