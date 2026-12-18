// POST /api/match {films:[{title, year}]}: finds each film from a Letterboxd export on TMDB.
import { handler } from "../lib/respond.js";
import { match } from "../lib/letterboxd.js";

export default handler((q, body) => match(body?.films), { cacheSeconds: 0 });
