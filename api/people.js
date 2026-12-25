// GET /api/people?q=tom+hanks: actors and directors by name, for looking up their movies.
import { handler } from "../lib/respond.js";
import { searchPeople } from "../lib/tmdb.js";

export default handler((q) => searchPeople(q.q), { cacheSeconds: 6 * 3600 });
