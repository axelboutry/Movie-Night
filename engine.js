// Shared picking logic and options. Pure functions, no DOM, no network:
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
  { id: "t:mind", name: "Mind-bending", keywords: ["surrealism", "psychological thriller", "nonlinear timeline", "amnesia", "virtual reality", "hallucination", "dream", "dreams", "alternate timeline", "multiple personality", "memory loss", "unreliable narrator", "existentialism"] },
  { id: "t:sad", name: "Tearjerker", keywords: ["tearjerker", "grief", "loss of loved one", "terminal illness", "cancer", "tragic love", "tragedy", "mourning", "melodrama", "holocaust (shoah)", "death of father", "death of mother", "dying and death", "death", "loss", "depression", "heartbreak", "mental illness", "leukemia", "alzheimer's disease", "family tragedy", "widow", "orphan"] },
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

// The one question. `want` is what each mood asks TMDB for (`wantTv` for shows, where that differs),
// `why` is the line on the pick. TMDB tags loosely (a Naruto movie is also "horror"), so `fits` checks
// that the mood is the main thing about a title: `at` says how early a tag comes in the title's list,
// `has` whether any of some tags is there.
export const MOODS = [
  { id: "laugh", name: "Laugh out loud", want: ["comedy"], why: "Because you want to laugh",
    fits: ({ at, has, first }) => (at("comedy") < 2 && !["crime", "mystery", "horror", "war", "thriller"].includes(first))
      || (at("comedy") < 4 && !has("drama", "thriller", "crime", "horror", "history", "war", "mystery")) },
  { id: "feelgood", name: "Feel-good", want: ["comedy", "family", "romance", "musical"], wantTv: ["comedy", "family"], why: "Because you want something feel-good",
    fits: ({ has, first, tv, drawn }) => has("comedy", "family", "musical") && !has("horror", "thriller", "crime", "war", "mystery")
      && (has("family") || (!has("action") && !drawn)) && !(tv && first === "drama") },
  { id: "action", name: "Big action", want: ["action"], why: "Because you want big action",
    fits: ({ at, first, tv }) => at("action") < (tv ? 2 : 3) && first !== "horror" },
  { id: "scary", name: "Scare me", want: ["horror"], why: "Because you want a scare",
    fits: ({ at, has, tv }) => (tv ? !has("comedy", "family", "kids")
      : at("horror") < at("comedy") && (at("horror") < 2 || (at("horror") < 3 && !has("fantasy", "adventure", "action", "family")))) },
  { id: "thrill", name: "Edge of my seat", want: ["thriller"], why: "Because you want something tense",
    fits: ({ at, has, tv, drawn }) => (tv || at("thriller") < 3) && !has("comedy", "family", "kids") && !drawn },
  { id: "mind", name: "Mind-bending", want: ["t:twist", "t:time", "t:worlds", "t:mind"], why: "Because you want your mind bent",
    fits: ({ has, tv, drawn }) => (has("scifi", "mystery") || (has("thriller") && !has("crime"))) && !has("family", "kids", "comedy")
      && (!has("adventure") || has("drama")) && (!has("action") || has("scifi")) && !(tv && ((has("crime") && !has("scifi")) || (drawn && has("action")))) },
  { id: "cry", name: "A good cry", want: ["drama", "t:sad"], why: "Because you want a good cry",
    fits: ({ at, has }) => at("drama") < 2 && !has("action", "horror", "thriller", "crime", "scifi", "mystery") && at("comedy") > 0 },
  { id: "romance", name: "Romantic", want: ["romance"], why: "Because you want something romantic",
    fits: ({ at, has, tv }) => !has("action", "horror", "thriller", "crime", "mystery", "kids")
      && (tv ? Math.min(at("drama"), at("comedy")) < 2 : at("romance") < 2 || (at("romance") < 3 && !has("adventure", "family"))) },
];

// Does a title really suit a mood? `ids` are its TMDB genres in TMDB's order, most telling first.
export function suits(mood, ids = [], tv = false) {
  const fits = MOODS.find((m) => m.id === mood)?.fits;
  if (!fits || !ids.length) return true;
  const tags = ids.map((id) => (id === 10762 ? "kids" : GENRES.find((g) => (tv ? g.tv : g.tmdb) === id)?.id)).filter(Boolean);
  // Animation is how it's made, not what it's like.
  const list = tags.filter((t) => t !== "animation");
  const at = (t) => (list.indexOf(t) + 1 || Infinity) - 1;
  // TV has one genre for action and adventure, and one for sci-fi and fantasy: `action` and `scifi` here.
  return fits({ at, has: (...some) => some.some((t) => list.includes(t)), first: list[0], tv, drawn: tags.includes("animation") });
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

// Languages to choose from, by TMDB's original-language code.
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
// Only languages we know, in list order.
export const languages = (ids = []) => LANGUAGES.filter((l) => ids.includes(l.id)).map((l) => l.id);

// Chosen decades as year ranges, with neighbours joined: 80s + 90s + 2010s -> 1980-1999, 2010-2019.
export const decadeRanges = (ids) => joined(DECADES, ids);
// How long a movie is, in minutes. They don't overlap, so any mix means something.
export const LENGTHS = [
  { id: "short", name: "Up to 90 min", from: 0, to: 90 },
  { id: "mid", name: "90 min to 2 hours", from: 91, to: 120 },
  { id: "long", name: "Over 2 hours", from: 121, to: Infinity },
];
export const lengthRanges = (ids) => joined(LENGTHS, ids);
function joined(all, ids = []) {
  const picked = all.filter((d) => ids.includes(d.id));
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
// Runtime range, in minutes. The top of the slider means no limit.
export const RUNTIME = { min: 60, max: 240, step: 15 };
export const runtime = (m) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}` : "");

// Ranks a page of movies for tonight: keeps TMDB's popularity order roughly,
// adds some randomness so the same mood doesn't always give the same answer,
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
