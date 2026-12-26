# Movie night

A phone-friendly movie picker. Choose your streaming services once, say what mood you're in and get one movie or TV show you can stream tonight, with its real poster, trailer and where it's streaming in the US. Movies and TV shows are kept apart everywhere.

- **Moods**: one question, eight answers, or **Surprise me**.
- **One pick at a time**: swipe left (or tap **Not this one**) for another, swipe right (or tap **Save for later**) to keep it. Narrow it down by length, decade, kids or language.
- **Trailers** play on the page.
- **New Releases wall**: well-rated movies from the last nine months that are streaming on your services now, one shelf per genre.
- **Search**: movies or TV shows, actors and directors. It copes with typos. A person's page shows their movies and TV shows, highest rated first.
- **My list**: what you saved, the services you have, what you've already seen (never picked again) and your Letterboxd account.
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

- `index.html`, `style.css`, `app.js`: the page and its screens.
- `back.js`: makes the browser's Back button, and swiping back on a phone, go to the previous screen.
- `spelling.js`: finds what someone meant when they mistype a title or a name.
- `engine.js`: moods, choices and ranking, shared by the page and the server.
- `api/`: small Vercel functions that call TMDB. The key stays on the server, in the `TMDB_API_KEY` environment variable, and never reaches the browser.
- `lib/tmdb.js`: turns choices into TMDB searches and tidies up the results.

Your services and lists are saved in your browser, so each phone keeps its own. Moods and choices aren't kept: every visit starts fresh.

## Run it on your computer (optional)

Needs Node 18 or newer.

```sh
cp .env.example .env   # then put your key after TMDB_API_KEY=
npm run dev            # http://localhost:3000
npm test               # runs against a fake TMDB, no key needed
```

This product uses the TMDB API but is not endorsed or certified by TMDB.
