// GET /api/person?id=31&services=netflix,hulu: an actor's or director's movies and shows, highest rated first.
import { handler } from "../lib/respond.js";
import { person } from "../lib/tmdb.js";

export default handler((q) => person(q), { cacheSeconds: 6 * 3600 });
