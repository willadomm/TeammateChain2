# MLB Teammate Chain

A website version of the "connect two MLB players through shared teammates"
project — built on top of your scraper output and `jsonconverter.py` logic.
Fully static (no backend required to run it, just to power the optional
leaderboard): just HTML/CSS/JS reading JSON files.

Three modes:

- **Daily Challenge** (the default tab) — a Wordle-style daily puzzle. Same
  two players for everyone each day, unlimited correct hops but capped at
  6 misses, a shareable emoji-grid result, personal streak tracking, and an
  optional live leaderboard.
- **Path Finder** — pick any two players, get the shortest chain between
  them, full path displayed.
- **Free Play** — the guessing game from `jsonconverter.py`
  (`determinedgameloop`/`randomgameloop`), played in the browser with any
  two players you choose.

## Running it locally

Browsers block a page from `fetch()`-ing local JSON files opened via
`file://`, so you need a tiny local server (no install required):

```bash
cd mlb-teammate-chain
python3 -m http.server 8000
```

Then open **http://localhost:8000** in your browser.

## Project structure

```
index.html                 Page structure
style.css                  Styling
app.js                     Data loading, BFS, autocomplete, all three modes
tools/
  generate_puzzles.py      Curates data/daily-puzzles.json from your rosters
  supabase-setup.sql       Leaderboard table + security policy definitions
data/
  manifest.json            List of team JSON files to load
  aliases.json              Name-fix map (raw scraped name -> canonical name)
  daily-puzzles.json        Curated bank of daily-challenge pairs
  leaderboard-config.js     Your Supabase project URL + anon key go here
  ANA.json, ARI.json, ...  Your scraper's output, one file per franchise code
```

## Setting the launch date

`app.js` has one constant that controls which puzzle shows on which day:

```js
const LAUNCH_DATE_UTC = Date.UTC(2026, 6, 25); // year, month (0-indexed), day
```

Puzzle #1 is whatever's at index 0 of `data/daily-puzzles.json` on this UTC
date; it advances by one entry per day and cycles once it reaches the end
of the bank. **Set this to your actual go-live date before deploying**, or
day 1 for your users won't line up with what you expect.

## Adding more daily puzzles

```bash
python3 tools/generate_puzzles.py
```

This mines `data/*.json` for well-known players (15+ team-season
appearances, unambiguous names) whose shortest teammate-chain distance is
2–4 hops, and appends new ones to `data/daily-puzzles.json` (it skips pairs
already in the file, so it's safe to re-run any time — e.g. after loading
more franchises — to top up the bank). Tune `TARGET_COUNT`, `MIN_PAR`,
`MAX_PAR`, or `MIN_APPEARANCES` at the top of the script to change the mix.

## Turning on the leaderboard

The site works fully without this — the Daily Challenge, streaks, and
share button all work with zero backend. The leaderboard specifically
needs a small hosted datastore, since that's the part where data has to
leave one person's browser. Using [Supabase](https://supabase.com) (free tier):

1. Create a free Supabase project.
2. Open the **SQL Editor** and run the contents of `tools/supabase-setup.sql`
   — this creates the `daily_scores` table with Row Level Security policies
   that allow public read and public insert (no login required to play).
3. Go to **Settings → API** and copy your **Project URL** and the
   **anon public** key (not the `service_role` key — that one must never
   ship in client-side code).
4. Paste both into `data/leaderboard-config.js`:

   ```js
   window.LEADERBOARD_CONFIG = {
     supabaseUrl: "https://xxxxxxxxxxxx.supabase.co",
     supabaseAnonKey: "eyJhbGciOi..."
   };
   ```

That's it — reload the site and the leaderboard section will start working.
Note this is a best-effort public leaderboard with no auth, fine for a fun
daily game among friends but not tamper-proof against a determined cheater.

## Adding more scraped teams

Your `webscraper.py` already writes exactly this format
(`[{"team": "COL 2020", "players": [...]}, ...]`) into
`json data only players/<CODE>.json`. To add a franchise to the site:

1. Run the scraper for that team code (`teamidentifiers = ["NYA"]`, etc.)
2. Copy the resulting `NYA.json` into this project's `data/` folder
3. Add `"NYA.json"` to the list in `data/manifest.json`
4. Optionally re-run `tools/generate_puzzles.py` to mine puzzles from the
   newly available rosters too

No other code changes needed.

## Currently loaded

14 franchises with real season data (ANA, ARI, ATL, BAL, BOS, BRO, BSN, CAL,
CHA, CHN, CIN, CLE, COL, ATH) plus BLN, which loaded with zero seasons — the
scraper didn't find any rosters for that code in this run. 90 daily puzzles
are pre-curated in `data/daily-puzzles.json`.

## Known data caveats (from `datafixes.txt`)

- **Simeon Woods Richardson** was scraped as "Woods Richardson" (a name-split
  bug in the scraper's HTML parsing). This is fixed at load time via
  `data/aliases.json` — add more entries there in the same format
  (`"Scraped Name": "Correct Full Name"`) as you find them, no need to
  re-scrape.
- **Same-name players** (e.g. father/son pairs like Cal Ripken Sr./Jr.) are
  sometimes disambiguated by the scraper appending a birth year
  (`"Cal Ripken 1960"`), but only for names that were already in
  `dupes.txt` at scrape time. `datafixes.txt` flags that this list is
  incomplete (e.g. Eric Young Jr./Sr., Matt Young) — those cases will
  currently show up merged into a single player, which can produce
  connections that aren't real. Fixing this at the root means re-running
  the scrape with a more complete `dupes.txt`, since the birth-year split
  happens during scraping, not after.
- The BFS path finder (and daily-puzzle answer reveal) caps search depth at
  8 hops for performance; if two players genuinely aren't connected within
  that in the currently loaded data, you'll see a "no connection found"
  message rather than an infinite search.
- `generate_puzzles.py` excludes any name containing a digit from being a
  puzzle *endpoint* (to avoid confusing disambiguated names like
  "Cal Ripken 1960" as a starting/target player), but such names can still
  appear as intermediate hops in a solution — that's intentional, it's
  part of the challenge.

## Deploying it for real

It's fully static, so any static host works — drag the whole folder into
[Netlify Drop](https://app.netlify.com/drop), or push it to a GitHub repo
and turn on GitHub Pages. No server-side code to configure, even with the
leaderboard turned on (Supabase's REST API is called directly from the
browser).
