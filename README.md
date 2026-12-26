# Movie night

A phone-friendly movie picker. Choose your streaming services once, answer six quick questions (who's watching, movies or shows, what you want and don't, decades, language, runtime) and get a movie you can stream tonight, with its real poster, trailer and where it's streaming in the US.

- **New Releases wall**: well-rated movies from the last nine months that are streaming on your services now.
- **Aisles**: who's watching, mood (with optional sections like Ghosts, Slashers or Heist), decades, time and genres to skip.
- **Swipe a pick**: left for the next one, right to save it to your watchlist.
- **Look up a movie, actor or director**: a person shows their movies, the ones on your services first. A movie shows its story, cast, scores, reviews and where to watch it; tap **Show me movies like this**.
- **Also show movies I'd have to rent or buy**: go beyond your services. Those picks are marked "Not on your services" and show where to rent or buy them.
- **Look up a TV show**: its own search, with the same details and **Show me shows like this**. Movies and shows are never mixed.
- **Just me / With others**: one pick at a time, or three tapes to vote on.
- **Nah, next** and **Just pick for me**.
- **Watchlist** and **Seen it** lists, kept on your phone. Seen movies never come up again.
- Live data from [TMDB](https://www.themoviedb.org/) with streaming info from JustWatch, styled like a 90s video rental store.

## Put it online (free, about 10 minutes)

You need two free accounts: TMDB (for the movie data) and Vercel (to host the app).

### 1. Get a TMDB key

1. Sign up at <https://www.themoviedb.org/signup> and confirm your email.
2. Go to <https://www.themoviedb.org/settings/api> and click **Create** (or **Request an API key**), then pick **Developer**.
3. Accept the terms and fill in the short form. For the app URL you can put `https://vercel.com` for now, and describe it as a personal movie picker.
4. On the API page, copy the **API Read Access Token** (the long one). The shorter **API Key** works too.

Keep it to yourself: don't paste it into chats, issues or code.

### 2. Put the app on Vercel

1. Sign up at <https://vercel.com/signup> with **Continue with GitHub**.
2. Click **Add New… → Project**, find **movie-night** and click **Import**. If it's not listed, click **Adjust GitHub App Permissions** and give Vercel access to the repo.
3. Leave the settings as they are (Framework Preset: **Other**). Open **Environment Variables** and add:
   - Key: `TMDB_API_KEY`
   - Value: the token you copied from TMDB
4. Click **Deploy**. After a minute you get a link like `movie-night-xyz.vercel.app`.

Open the link on your phone. In Safari, tap Share → **Add to Home Screen** to get an app icon.

If you add or change the key later: Vercel project → **Settings → Environment Variables**, then **Deployments → ⋯ → Redeploy**.

## How it works

- `index.html`, `app.js`: the page and its screens.
- `back.js`: makes the browser's Back button, and swiping back on a phone, go to the previous screen.
- `engine.js`: quiz options and ranking, shared by the page and the server.
- `api/movies.js`, `api/movie.js`, `api/search.js`, `api/people.js`, `api/person.js`, `api/like.js`: small Vercel functions that call TMDB. The key stays on the server, in the `TMDB_API_KEY` environment variable, and never reaches the browser.
- `lib/tmdb.js`: turns quiz answers into TMDB searches and tidies up the results.

Your services and lists are saved in your browser, so each phone keeps its own. Quiz answers aren't kept: every new search starts blank.

## Run it on your computer (optional)

Needs Node 18 or newer.

```sh
cp .env.example .env   # then put your key after TMDB_API_KEY=
npm run dev            # http://localhost:3000
npm test               # runs against a fake TMDB, no key needed
```

This product uses the TMDB API but is not endorsed or certified by TMDB.
