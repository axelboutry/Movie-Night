// Shared picking logic and quiz options. Pure functions, no DOM, no network:
// used by the browser (app.js) and by the serverless functions (lib/tmdb.js).

export const SERVICES = [
  { id: "netflix", name: "Netflix", color: "#e50914" },
  { id: "prime", name: "Prime Video", color: "#1399ff" },
  { id: "disney", name: "Disney+", color: "#1a3cff" },
  { id: "hulu", name: "Hulu", color: "#1ce783" },
  { id: "hbo", name: "HBO Max", color: "#7b2cff" },
  { id: "apple", name: "Apple TV", color: "#d9d9d9" },
  { id: "peacock", name: "Peacock", color: "#f5b400" },
  { id: "paramount", name: "Paramount+", color: "#0064ff" },
];

// TMDB genre ids: 28 Action, 12 Adventure, 16 Animation, 35 Comedy, 80 Crime, 99 Documentary,
// 18 Drama, 10751 Family, 14 Fantasy, 36 History, 27 Horror, 10402 Music, 9648 Mystery,
// 10749 Romance, 878 Science Fiction, 53 Thriller, 10752 War.
//
// Each mood is a TMDB search:
//   genres    any of these genres          all       every one of these genres
//   keywords  any of these TMDB keywords   fallback  genres to use if no keyword is found
//   avoid     genres left out              extra     other /discover filters
//   skips     "Skip tonight" chips that contradict the mood (picking one turns the other off)
//   kids      replaces the above when "Kids are watching too" is on
//   months    only offered in these months (0 = January)
//   subs      optional sections of the aisle (Ghosts, Slashers...), each a set of TMDB keywords
export const MOODS = [
  { id: "laugh", name: "Laugh out loud", genres: [35], avoid: [27, 18, 10752],
    subs: [
      { id: "romcom", name: "Rom-com", keywords: ["romantic comedy"] },
      { id: "spoof", name: "Spoofs", keywords: ["spoof", "parody"] },
      { id: "dark", name: "Dark comedy", keywords: ["dark comedy", "black comedy"] },
      { id: "buddy", name: "Buddy comedy", keywords: ["buddy comedy"] },
      { id: "mock", name: "Mockumentary", keywords: ["mockumentary"] },
    ] },
  { id: "feelgood", name: "Feel-good", genres: [35, 10751, 10749, 10402], avoid: [27, 53, 80, 10752], extra: { "vote_average.gte": 7 } },
  { id: "romance", name: "Romantic", genres: [10749], avoid: [27, 53], skips: ["romance"],
    subs: [
      { id: "romcom", name: "Rom-com", keywords: ["romantic comedy"] },
      { id: "period", name: "Period piece", keywords: ["period drama", "19th century"] },
      { id: "tragic", name: "Doomed love", keywords: ["tragic love", "forbidden love"] },
    ] },
  { id: "cry", name: "A good cry", all: [18], avoid: [35, 27, 28], skips: ["drama"], extra: { "vote_average.gte": 7 },
    subs: [
      { id: "family", name: "Family ties", keywords: ["family relationships", "father son relationship", "mother daughter relationship"] },
      { id: "illness", name: "Illness", keywords: ["cancer", "terminal illness"] },
      { id: "animals", name: "Animals", keywords: ["dog", "pet"] },
      { id: "war", name: "War stories", keywords: ["world war ii", "world war i"] },
    ] },
  { id: "thrill", name: "Edge-of-seat thriller", genres: [53], avoid: [27, 10751, 16, 35],
    subs: [
      { id: "heist", name: "Heist", keywords: ["heist"] },
      { id: "spy", name: "Spies", keywords: ["spy", "espionage"] },
      { id: "psych", name: "Psychological", keywords: ["psychological thriller"] },
      { id: "survival", name: "Survival", keywords: ["survival"] },
      { id: "conspiracy", name: "Conspiracy", keywords: ["conspiracy"] },
      { id: "killer", name: "Serial killer", keywords: ["serial killer"] },
    ] },
  { id: "mystery", name: "Whodunit", genres: [9648], keywords: ["whodunit", "murder mystery", "detective"], fallback: [9648], avoid: [27],
    subs: [
      { id: "detective", name: "Detective", keywords: ["detective", "private detective"] },
      { id: "murder", name: "Murder mystery", keywords: ["murder mystery", "whodunit"] },
      { id: "noir", name: "Noir", keywords: ["film noir", "neo-noir"] },
    ] },
  { id: "mind", name: "Mind-bending", genres: [878, 9648, 53], keywords: ["twist ending", "time travel", "time loop", "parallel world", "alternate reality", "dream", "simulated reality"], avoid: [10751, 16], skips: [],
    subs: [
      { id: "time", name: "Time travel", keywords: ["time travel", "time loop"] },
      { id: "twist", name: "Twist ending", keywords: ["twist ending"] },
      { id: "worlds", name: "Other worlds", keywords: ["parallel world", "alternate reality", "simulated reality"] },
      { id: "dreams", name: "Dreams", keywords: ["dream", "lucid dreaming"] },
    ] },
  { id: "true", name: "True story", keywords: ["based on true story", "biography", "based on real events"], fallback: [36], avoid: [27, 16, 99],
    subs: [
      { id: "sports", name: "Sports", keywords: ["sports", "boxing", "basketball", "baseball"] },
      { id: "crime", name: "Crime", keywords: ["true crime", "con artist", "heist"] },
      { id: "war", name: "War", keywords: ["world war ii", "world war i"] },
      { id: "music", name: "Music", keywords: ["musician", "rock band", "singer"] },
    ] },
  { id: "action", name: "Big action", genres: [28], avoid: [27],
    subs: [
      { id: "martial", name: "Martial arts", keywords: ["martial arts", "kung fu"] },
      { id: "heist", name: "Heist", keywords: ["heist"] },
      { id: "spy", name: "Spies", keywords: ["spy", "secret agent"] },
      { id: "disaster", name: "Disaster", keywords: ["disaster", "natural disaster"] },
      { id: "cars", name: "Car chases", keywords: ["car chase", "street racing"] },
      { id: "heroes", name: "Superheroes", keywords: ["superhero"] },
      { id: "revenge", name: "Revenge", keywords: ["revenge"] },
    ] },
  { id: "epic", name: "Epic adventure", genres: [12, 14], avoid: [27, 35],
    subs: [
      { id: "space", name: "Space", keywords: ["space", "outer space", "space opera"] },
      { id: "swords", name: "Swords and sorcery", keywords: ["sword and sorcery", "dragon", "wizard"] },
      { id: "treasure", name: "Treasure hunt", keywords: ["treasure hunt", "treasure"] },
      { id: "history", name: "Historical epic", keywords: ["ancient rome", "medieval", "ancient greece"] },
    ] },
  { id: "animated", name: "Animated", all: [16], skips: ["animation"],
    subs: [
      { id: "stop", name: "Stop-motion", keywords: ["stop motion"] },
      { id: "anime", name: "Anime", keywords: ["anime"] },
      { id: "musical", name: "Musicals", keywords: ["musical"] },
    ] },
  { id: "holiday", name: "Christmas movie", keywords: ["christmas", "christmas eve", "santa claus"], fallback: [10751], avoid: [27], months: [10, 11] },
  { id: "classic", name: "A classic", extra: { "primary_release_date.lte": "1999-12-31", "vote_average.gte": 7.5, "vote_count.gte": 1500 }, sort: "vote_count.desc" },
  {
    id: "scary", name: "Scare me", genres: [27], skips: ["horror"],
    subs: [
      { id: "ghosts", name: "Ghosts", keywords: ["ghost", "haunting", "haunted house"] },
      { id: "slashers", name: "Slashers", keywords: ["slasher", "serial killer"] },
      { id: "zombies", name: "Zombies", keywords: ["zombie"] },
      { id: "vampires", name: "Vampires", keywords: ["vampire"] },
      { id: "body", name: "Body horror", keywords: ["body horror"] },
      { id: "possession", name: "Possession", keywords: ["demonic possession", "exorcism"] },
      { id: "folk", name: "Folk horror", keywords: ["folk horror", "cult"] },
      { id: "creatures", name: "Creature feature", keywords: ["creature", "giant monster"] },
      { id: "found", name: "Found footage", keywords: ["found footage"] },
    ],
    kids: {
      name: "Spooky, kid-safe", genres: [10751, 16, 14], keywords: ["halloween", "ghost", "monster", "witch", "haunted house", "vampire", "werewolf", "skeleton"], fallback: [10751, 16], avoid: [], allowHorror: true,
      subs: [
        { id: "ghosts", name: "Ghosts", keywords: ["ghost"] },
        { id: "monsters", name: "Monsters", keywords: ["monster"] },
        { id: "witches", name: "Witches", keywords: ["witch"] },
        { id: "halloween", name: "Halloween", keywords: ["halloween"] },
      ],
    },
  },
  { id: "any", name: "Surprise me" },
];

// The mood as it applies tonight: the kids version when kids are watching.
export function moodSpec(id, kids) {
  const m = MOODS.find((x) => x.id === id) || MOODS.find((x) => x.id === "any");
  return kids && m.kids ? { ...m, ...m.kids, id: m.id } : m;
}

// Moods to offer this month (seasonal ones only in season).
export const moodsFor = (month = new Date().getMonth()) => MOODS.filter((m) => !m.months || m.months.includes(month));

// Older saved answers, mapped to today's moods.
export const OLD_MOODS = { feels: "cry", cozy: "feelgood" };

export const TIMES = [
  { id: "short", name: "Under 1h 45", max: 105 },
  { id: "mid", name: "Up to 2h 15", max: 135 },
  { id: "any", name: "Long is fine", max: 999 },
];

export const DECADES = [
  { id: "old", name: "Before 1960", from: 1900, to: 1959 },
  { id: "1960", name: "60s", from: 1960, to: 1969 },
  { id: "1970", name: "70s", from: 1970, to: 1979 },
  { id: "1980", name: "80s", from: 1980, to: 1989 },
  { id: "1990", name: "90s", from: 1990, to: 1999 },
  { id: "2000", name: "2000s", from: 2000, to: 2009 },
  { id: "2010", name: "2010s", from: 2010, to: 2019 },
  { id: "2020", name: "2020s", from: 2020, to: 2029 },
];

// Languages for the World cinema aisle, by TMDB's original-language code.
export const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "fr", name: "French" },
  { id: "es", name: "Spanish" },
  { id: "it", name: "Italian" },
  { id: "de", name: "German" },
  { id: "pt", name: "Portuguese" },
  { id: "ko", name: "Korean" },
  { id: "ja", name: "Japanese" },
  { id: "zh", name: "Mandarin" },
  { id: "cn", name: "Cantonese" },
  { id: "hi", name: "Hindi" },
  { id: "sv", name: "Swedish" },
  { id: "da", name: "Danish" },
];
export const FOREIGN = LANGUAGES.filter((l) => l.id !== "en").map((l) => l.id);
// Only languages we know, in list order.
export const languages = (ids = []) => LANGUAGES.filter((l) => ids.includes(l.id)).map((l) => l.id);

// Chosen decades as year ranges, with neighbours joined: 80s + 90s + 2010s -> 1980-1999, 2010-2019.
export function decadeRanges(ids = []) {
  const picked = DECADES.filter((d) => ids.includes(d.id));
  const out = [];
  for (const d of picked) {
    const last = out[out.length - 1];
    if (last && last.to + 1 === d.from) last.to = d.to;
    else out.push({ from: d.from, to: d.to });
  }
  return out;
}

// Genres you can skip tonight. Superheroes aren't a TMDB genre, so they're skipped by keyword.
export const GENRES = [
  { id: "comedy", name: "Comedy", tmdb: 35 },
  { id: "action", name: "Action", tmdb: 28 },
  { id: "adventure", name: "Adventure", tmdb: 12 },
  { id: "thriller", name: "Thriller", tmdb: 53 },
  { id: "horror", name: "Horror", tmdb: 27 },
  { id: "romance", name: "Romance", tmdb: 10749 },
  { id: "drama", name: "Drama", tmdb: 18 },
  { id: "scifi", name: "Sci-fi", tmdb: 878 },
  { id: "fantasy", name: "Fantasy", tmdb: 14 },
  { id: "animation", name: "Animation", tmdb: 16 },
  { id: "family", name: "Family", tmdb: 10751 },
  { id: "musical", name: "Musicals", tmdb: 10402 },
  { id: "superhero", name: "Superheroes", keyword: "superhero" },
  { id: "crime", name: "Crime", tmdb: 80 },
  { id: "mystery", name: "Mystery", tmdb: 9648 },
  { id: "war", name: "War", tmdb: 10752 },
  { id: "western", name: "Western", tmdb: 37 },
  { id: "history", name: "History", tmdb: 36 },
  { id: "documentary", name: "Documentary", tmdb: 99 },
];

// Skips that would contradict a mood: ones it names itself, a genre it needs (all),
// or skips that together remove every genre it could use. The mood wins over these.
export function clashes(mood, skipIds = []) {
  const picked = GENRES.filter((g) => skipIds.includes(g.id));
  const out = new Set(picked.filter((g) => (mood.skips || []).includes(g.id)).map((g) => g.id));
  for (const g of picked) if ((mood.all || []).includes(g.tmdb)) out.add(g.id);
  const any = mood.genres || [];
  const left = any.filter((t) => !picked.some((g) => g.tmdb === t));
  if (any.length && !left.length) for (const g of picked) if (any.includes(g.tmdb)) out.add(g.id);
  return [...out];
}

export const runtime = (m) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}` : "");

// Ranks a page of movies for tonight: keeps TMDB's popularity order roughly,
// adds some randomness so the same quiz doesn't always give the same answer,
// drops anything already seen, boosts the watchlist and better-rated movies, and sends ones
// you passed on before to the back.
export function rank(movies, prefs, rand = Math.random) {
  const seen = new Set(prefs.seen || []);
  const watch = new Set(prefs.watch || []);
  const passed = new Set(prefs.passed || []);
  return movies
    .filter((m) => !seen.has(m.id))
    .map((m, i) => ({ m, score: i - rand() * 8 - ((m.rating || 6.5) - 6.5) * 4 - (watch.has(m.id) ? 6 : 0) + (passed.has(m.id) ? 40 : 0) - (prefs.anywhere && (m.services || []).some((s) => (prefs.services || []).includes(s)) ? 3 : 0) }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.m);
}

export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A short line on why this movie came up.
export function reason(m, prefs) {
  const bits = [];
  const mood = moodSpec(prefs.mood, prefs.kids);
  if (prefs.liked) bits.push(`because you liked ${prefs.liked}`);
  else if (mood.id !== "any") {
    const sub = (mood.subs || []).find((x) => x.id === prefs.sub);
    bits.push(mood.name.toLowerCase() + (sub ? `: ${sub.name.toLowerCase()}` : ""));
  }
  if ((prefs.watch || []).includes(m.id)) bits.push("on your watchlist");
  if (prefs.kids) bits.push("rated G or PG");
  const on = SERVICES.filter((s) => (m.services || []).includes(s.id) && (prefs.services || []).includes(s.id));
  if (on.length) bits.push("on " + on.map((s) => s.name).join(" and "));
  return bits.join(", ");
}
