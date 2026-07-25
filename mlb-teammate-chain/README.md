# MLB Teammate Chain

A website version of the "connect two MLB players through shared teammates"
project — built on top of your scraper output and `jsonconverter.py` logic.
Fully static (no backend, no build step): just HTML/CSS/JS reading JSON files.

Two modes:

- **Path Finder** — pick two players, get the shortest chain between them,
  full path displayed (this is `nextsteps.txt` item #1).
- **Chain Game** — the guessing game from `jsonconverter.py`
  (`determinedgameloop`/`randomgameloop`), played in the browser: you're
  given a start and target player and have to name real teammates one hop
  at a time until you connect them.

Both modes also have a "Random matchup" button (`randomgameloop`'s random
player selection, but it retries internally so it usually lands on a pair
that's actually connected in the loaded data).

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
index.html          Page structure
style.css            Styling
app.js               Data loading, BFS path-finding, autocomplete, both game modes
data/
  manifest.json      List of team JSON files to load — edit this when you add teams
  aliases.json        Name-fix map (raw scraped name -> canonical name)
  ANA.json, ARI.json, ...   Your scraper's output, one file per franchise code
```

## Adding more scraped teams

Your `webscraper.py` already writes exactly this format
(`[{"team": "COL 2020", "players": [...]}, ...]`) into
`json data only players/<CODE>.json`. To add a franchise to the site:

1. Run the scraper for that team code (`teamidentifiers = ["NYA"]`, etc.)
2. Copy the resulting `NYA.json` into this project's `data/` folder
3. Add `"NYA.json"` to the list in `data/manifest.json`

No other code changes needed — the app rebuilds its player index from
whatever's listed in the manifest every time it loads.

## Currently loaded

14 franchises with real season data (ANA, ARI, ATL, BAL, BOS, BRO, BSN, CAL,
CHA, CHN, CIN, CLE, COL, ATH) plus BLN, which loaded with zero seasons — the
scraper didn't find any rosters for that code in this run.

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
- The BFS path finder caps search depth at 8 hops for performance; if two
  players genuinely aren't connected within that in the currently loaded
  data, you'll see a "no connection found" message rather than an infinite
  search.

## Deploying it for real

It's fully static, so any static host works — drag the whole folder into
[Netlify Drop](https://app.netlify.com/drop), or push it to a GitHub repo
and turn on GitHub Pages. No server-side code to configure.
