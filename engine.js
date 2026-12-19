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

// What you want tonight is a set of picks, each one included or left out:
//   genres  TMDB genres (Superheroes is a TMDB keyword, not a genre)
//   themes  narrower ideas (Heist, Ghosts, Time travel...), each a set of TMDB keywords
// Included picks match "any" (OR) or "all" (AND); left-out picks are always NOT.
// Theme ids start with "t:" so they never collide with genre ids.
export const THEMES = [
  { id: "t:heist", name: "Heist", keywords: ["heist"] },
  { id: "t:spy", name: "Spies", keywords: ["spy", "espionage", "secret agent"] },
  { id: "t:twist", name: "Twist ending", keywords: ["twist ending"] },
  { id: "t:time", name: "Time travel", keywords: ["time travel", "time loop"] },
  { id: "t:worlds", name: "Other worlds", keywords: ["parallel world", "alternate reality", "simulated reality"] },
  { id: "t:space", name: "Space", keywords: ["space", "outer space", "space opera"] },
  { id: "t:true", name: "Based on a true story", keywords: ["based on true story", "biography", "based on real events"] },
  { id: "t:sports", name: "Sports", keywords: ["sports", "boxing", "basketball", "baseball"] },
  { id: "t:music", name: "Music and bands", keywords: ["musician", "rock band", "singer"] },
  { id: "t:romcom", name: "Rom-com", keywords: ["romantic comedy"] },
  { id: "t:spoof", name: "Spoofs", keywords: ["spoof", "parody"] },
  { id: "t:dark", name: "Dark comedy", keywords: ["dark comedy", "black comedy"] },
  { id: "t:buddy", name: "Buddy comedy", keywords: ["buddy comedy"] },
  { id: "t:martial", name: "Martial arts", keywords: ["martial arts", "kung fu"] },
  { id: "t:cars", name: "Car chases", keywords: ["car chase", "street racing"] },
  { id: "t:disaster", name: "Disaster", keywords: ["disaster", "natural disaster"] },
  { id: "t:revenge", name: "Revenge", keywords: ["revenge"] },
  { id: "t:survival", name: "Survival", keywords: ["survival"] },
  { id: "t:conspiracy", name: "Conspiracy", keywords: ["conspiracy"] },
  { id: "t:psych", name: "Psychological", keywords: ["psychological thriller"] },
  { id: "t:killer", name: "Serial killer", keywords: ["serial killer"] },
  { id: "t:whodunit", name: "Whodunit", keywords: ["whodunit", "murder mystery"] },
  { id: "t:detective", name: "Detectives", keywords: ["detective", "private detective"] },
  { id: "t:noir", name: "Noir", keywords: ["film noir", "neo-noir"] },
  { id: "t:swords", name: "Swords and sorcery", keywords: ["sword and sorcery", "dragon", "wizard"] },
  { id: "t:epic", name: "Historical epic", keywords: ["ancient rome", "medieval", "ancient greece"] },
  { id: "t:period", name: "Period piece", keywords: ["period drama", "19th century"] },
  { id: "t:wars", name: "World wars", keywords: ["world war ii", "world war i"] },
  { id: "t:ghosts", name: "Ghosts", keywords: ["ghost", "haunting", "haunted house"] },
  { id: "t:slasher", name: "Slashers", keywords: ["slasher"] },
  { id: "t:zombies", name: "Zombies", keywords: ["zombie"] },
  { id: "t:vampires", name: "Vampires", keywords: ["vampire"] },
  { id: "t:possession", name: "Possession", keywords: ["demonic possession", "exorcism"] },
  { id: "t:creatures", name: "Monsters and aliens", keywords: ["alien", "creature", "giant monster", "monster", "alien life-form"] },
  { id: "t:body", name: "Body horror", keywords: ["body horror"] },
  { id: "t:found", name: "Found footage", keywords: ["found footage"] },
  { id: "t:anime", name: "Anime", keywords: ["anime"] },
  { id: "t:stop", name: "Stop-motion", keywords: ["stop motion"] },
  { id: "t:animals", name: "Animals", keywords: ["dog", "pet", "animal"] },
  { id: "t:christmas", name: "Christmas", keywords: ["christmas", "christmas eve", "santa claus"] },
];

// Moods only ever add: each one brings in its genres (or themes). Genres you don't want are
// left out separately, so picking a mood never removes anything.
export const PRESETS = [
  // core: shown up front; the rest sit behind "More moods".
  { id: "laugh", name: "Laugh out loud", want: ["comedy"], core: true },
  { id: "feelgood", name: "Feel-good", want: ["comedy", "family", "romance", "musical"], core: true },
  { id: "action", name: "Big action", want: ["action"], core: true },
  { id: "scary", name: "Scare me", want: ["horror"], core: true },
  { id: "thrill", name: "Edge of my seat", want: ["thriller"], core: true },
  { id: "mind", name: "Mind-bending", want: ["t:twist", "t:time", "t:worlds"], core: true },
  { id: "cry", name: "A good cry", want: ["drama"], core: true },
  { id: "romance", name: "Romantic", want: ["romance"], core: true },
  { id: "epic", name: "Epic adventure", want: ["adventure", "fantasy"] },
  { id: "scifi", name: "Sci-fi", want: ["scifi"] },
  { id: "crime", name: "Crime", want: ["crime"] },
  { id: "whodunit", name: "Whodunit", want: ["mystery"] },
  { id: "heroes", name: "Superheroes", want: ["superhero"] },
  { id: "true", name: "True story", want: ["t:true"] },
  { id: "animated", name: "Animated", want: ["animation"] },
  { id: "family", name: "Family", want: ["family"] },
  { id: "musical", name: "Musicals", want: ["musical"] },
  { id: "war", name: "War", want: ["war"] },
  { id: "western", name: "Western", want: ["western"] },
  { id: "history", name: "History", want: ["history"] },
  { id: "docs", name: "Documentary", want: ["documentary"] },
  { id: "christmas", name: "Christmas", want: ["t:christmas"], months: [10, 11] },
];
export const presetsFor = (month = new Date().getMonth()) => PRESETS.filter((p) => !p.months || p.months.includes(month));

// What the chosen moods and themes ask TMDB for. "any": a movie can match any of them.
// "all": it has to match every mood (each by its main genre), e.g. Big action + Scare me.
export function wantFor({ moods = [], themes = [], match = "any" } = {}) {
  const picked = PRESETS.filter((p) => moods.includes(p.id));
  const fromMoods = match === "all" ? picked.map((p) => p.want[0]) : picked.flatMap((p) => p.want);
  return [...new Set([...fromMoods, ...themes])];
}
// Genres a chosen mood needs, so they can't also be left out.
export const neededBy = (moods = []) => new Set(PRESETS.filter((p) => moods.includes(p.id)).flatMap((p) => p.want));

// Older saved answers (moods before they could be mixed, and include picks), turned into moods.
export const OLD_MOODS = { feels: "cry", cozy: "feelgood", holiday: "christmas", mystery: "whodunit", any: null, classic: null };
export function fromOld({ mood, want } = {}) {
  const moods = [], themes = [];
  if (mood) {
    const id = mood in OLD_MOODS ? OLD_MOODS[mood] : mood;
    if (PRESETS.some((p) => p.id === id)) moods.push(id);
  }
  for (const w of want || []) {
    if (w.startsWith("t:")) themes.push(w);
    else {
      const p = PRESETS.find((x) => x.want.length === 1 && x.want[0] === w);
      if (p && !moods.includes(p.id)) moods.push(p.id);
    }
  }
  return { moods, themes };
}

// The chosen moods in plain words: "Big action and Scare me, not Animation".
export function describeMoods({ moods = [], themes = [], skip = [], match = "any" } = {}) {
  const join = (names, word) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${word} ${names.at(-1)}`);
  const yes = join([...PRESETS.filter((p) => moods.includes(p.id)).map((p) => p.name), ...themes.map(pickName)], match === "all" ? "and" : "or");
  const not = skip.length ? `not ${join(skip.map(pickName), "or")}` : "";
  return [yes, not].filter(Boolean).join(", ");
}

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

// Genres to include or leave out. Superheroes aren't a TMDB genre, so they go by keyword.
// tv: the closest TMDB TV genre; tvKeyword: for genres TV doesn't have.
export const GENRES = [
  { id: "comedy", name: "Comedy", tmdb: 35, tv: 35 },
  { id: "action", name: "Action", tmdb: 28, tv: 10759 },
  { id: "adventure", name: "Adventure", tmdb: 12, tv: 10759 },
  { id: "thriller", name: "Thriller", tmdb: 53, tvKeyword: "thriller" },
  { id: "horror", name: "Horror", tmdb: 27, tvKeyword: "horror" },
  { id: "romance", name: "Romance", tmdb: 10749, tvKeyword: "romance" },
  { id: "drama", name: "Drama", tmdb: 18, tv: 18 },
  { id: "scifi", name: "Sci-fi", tmdb: 878, tv: 10765 },
  { id: "fantasy", name: "Fantasy", tmdb: 14, tv: 10765 },
  { id: "animation", name: "Animation", tmdb: 16, tv: 16 },
  { id: "family", name: "Family", tmdb: 10751, tv: 10751 },
  { id: "musical", name: "Musicals", tmdb: 10402, tvKeyword: "musical" },
  { id: "superhero", name: "Superheroes", keyword: "superhero" },
  { id: "crime", name: "Crime", tmdb: 80, tv: 80 },
  { id: "mystery", name: "Mystery", tmdb: 9648, tv: 9648 },
  { id: "war", name: "War", tmdb: 10752, tv: 10768 },
  { id: "western", name: "Western", tmdb: 37, tv: 37 },
  { id: "history", name: "History", tmdb: 36, tvKeyword: "history" },
  { id: "documentary", name: "Documentary", tmdb: 99, tv: 99 },
];

export const PICKS = [...GENRES, ...THEMES];
export const pickName = (id) => PICKS.find((p) => p.id === id)?.name || id;

// Picks in plain words: "Comedy and Action, not Romance".
export function describe({ want = [], no = [], match = "any" } = {}) {
  const join = (ids, word) => {
    const names = ids.map(pickName);
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${word} ${names.at(-1)}`;
  };
  const yes = join(want, match === "all" ? "and" : "or");
  const not = no.length ? `not ${join(no, "or")}` : "";
  return [yes, not].filter(Boolean).join(", ");
}

// Runtime range, in minutes. The top of the slider means no limit.
export const RUNTIME = { min: 60, max: 240, step: 15 };
export function runtimeLabel(min, max) {
  const lo = min > RUNTIME.min ? runtime(min) : "";
  const hi = max < RUNTIME.max ? runtime(max) : "";
  if (lo && hi) return `Between ${lo} and ${hi}`;
  if (hi) return `Up to ${hi}`;
  if (lo) return `At least ${lo}`;
  return "Any length";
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
  if (prefs.liked) bits.push(`because you liked ${prefs.liked}`);
  else {
    const what = describeMoods(prefs);
    if (what) bits.push(what.toLowerCase());
  }
  if ((prefs.watch || []).includes(m.id)) bits.push("on your watchlist");
  if (prefs.kids) bits.push(m.kind === "tv" ? "fine for kids" : "rated G or PG");
  const on = SERVICES.filter((s) => (m.services || []).includes(s.id) && (prefs.services || []).includes(s.id));
  if (on.length) bits.push("on " + on.map((s) => s.name).join(" and "));
  return bits.join(", ");
}
