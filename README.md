# Arab World Geography Games

An Arabic-first geography quiz website, with an English switch, about the 22 member states of
the Arab League. Players type names from memory, and each correct answer lights up on a 3-D globe.
There are four games: **Countries**, **Capitals**, **Subdivisions** (one country or the whole Arab world)
and **Cities** (no limit).

The games are a **static site** (HTML, CSS and JavaScript). **Accounts** and the locked whole-world games also
need the small server in `functions/` and `server/`, which runs on Cloudflare Pages with a D1 database (see §9 and §10).

---

## 1. Run it on your computer

You need **Node.js 20 or newer** (check with `node -v`; get it from https://nodejs.org).
Open a terminal in this folder, then install the packages once:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the address it prints (usually http://localhost:5173). Edits to files under `src/` show
up in the browser straight away. Stop the server with <kbd>Ctrl</kbd>+<kbd>C</kbd>.

Developer-only pages (not part of the published site):

| Page | What it shows |
|---|---|
| http://localhost:5173/preview.html | The map edits (Western Sahara, Palestine, Golan…) with test points |
| http://localhost:5173/globe-demo.html | The globe on its own, with a speed readout |
| http://localhost:5173/engine-demo.html | A quick launcher for every game type |

Accounts don't work in `npm run dev` on its own. To try them, build the site and start Cloudflare's local server
(it keeps its own test database in `.wrangler/`; put `SETUP_CODE=some-test-code-123` in a file called `.dev.vars`):

```bash
npm run build
```

```bash
npm run server
```

Then open http://localhost:8788.

## 2. Test it

```bash
npm test
```

There are over 300 automated checks, including:

- **Answer matching:** Arabic spelling variants, English prefixes, shared names, and "city, country" input with both commas.
- **Countries and subdivisions:** every one of them can be drawn and guessed.
- **Cities:** every city is guessable and lies in its country.
- **Map rules:** the name "Israel" appears nowhere in the data.
- **File sizes:** each data file stays under its size limit.

## 3. Build the finished site

```bash
npm run build
```

This writes the finished site to `dist/`. To try that exact version locally (without accounts), run:

```bash
npm run preview
```

Then open http://localhost:4173.

## 4. Put it online

**The site is live at https://arabgeogames.com** (Cloudflare Pages, built from
https://github.com/AGG226/arab-geo-games; also reachable at https://arab-geo-games.pages.dev).
Every `git push` to `main` redeploys it in about a minute. The domain is registered with Cloudflare and
connected under **Workers & Pages → arab-geo-games → Custom domains**.
The steps below are how it was set up, for reference or for moving to another host.

The map data in `public/data/` is **already generated and committed**, so hosts only need to run
`npm run build`. They never run the data pipeline, which downloads about 250 MB.

First put the project on GitHub (all three hosts can deploy from it):

1. Create an empty repository on https://github.com/new (for example `arab-geo-games`).
2. In this folder:

```bash
git add -A
```

```bash
git commit -m "Arab World Geography Games"
```

```bash
git branch -M main
```

```bash
git remote add origin https://github.com/YOUR-NAME/arab-geo-games.git
```

```bash
git push -u origin main
```

Then pick **one** host.

### Option A: Cloudflare Pages (recommended: fast in the Middle East and North Africa, free)

1. Sign in at https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Choose your repository.
3. Build settings:
   - **Framework preset:** None
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variable:** `NODE_VERSION` = `22`
4. Click **Save and Deploy**. After a minute the site is live at `https://<project>.pages.dev`.
5. **Your own domain:** in the project, open **Custom domains** → **Set up a custom domain**, and follow the steps.
   If the domain's DNS is already on Cloudflare, this takes a few clicks.

Every later `git push` redeploys automatically. Caching rules come from `public/_headers`.

### Option B: Netlify

1. Sign in at https://app.netlify.com → **Add new site** → **Import an existing project** → GitHub → choose the repository.
2. Netlify reads `netlify.toml`, which sets the build command `npm run build`, the publish folder `dist` and Node 22. Click **Deploy**.
3. **Your own domain:** **Domain management** → **Add a domain**.

### Option C: GitHub Pages

1. On GitHub, open the repository's **Settings** → **Pages** → **Build and deployment** → **Source: GitHub Actions**.
2. The workflow `.github/workflows/deploy-github-pages.yml` tests, builds and publishes the site. It is switched off
   because the site is on Cloudflare: run it from the **Actions** tab, or follow the note at its top to run it on every push.
3. The site appears at `https://YOUR-NAME.github.io/arab-geo-games/`. For your own domain, use **Settings** → **Pages** → **Custom domain**.

(GitHub Pages ignores `public/_headers`. The site still works, with default caching.)

### Before going live: checklist

- [ ] **Privacy policy:** when you switch on ads or add analytics, update the "Ads" / "Analytics" sections of `privacy.html` (name the provider) and its "Last updated" date.
- [ ] **Blurbs:** review the 490 texts in `reports/blurbs-review.md`, then mark each one checked in `data/blurbs.json` (see §6).
- [ ] **Ads:** when you have an ad account, follow the steps at the top of `src/ads/config.js`.
- [ ] **Cookie consent:** if you show ads to visitors from Europe, set `required: true` in `src/consent.js` (or plug in a certified consent tool).
- [ ] **`public/ads.txt`:** replace the placeholder with the line your ad network gives you.

## 5. Folders

| Folder / file | What's in it |
|---|---|
| `index.html`, `choose.html`, `play.html` | Home page, country chooser, game page |
| `about.html`, `how-to-play.html`, `privacy.html`, `credits.html` | Text pages; each holds its Arabic and English text |
| `src/` | The site's code: `globe/` (drawing), `game/` (matching, sessions), `ui/` (input, list, cards), `pages/` (one script per page), `ads/`, `i18n.js` (all interface text in both languages) |
| `public/data/` | Generated map and place data. **Don't edit it by hand**: change `data/` and re-run the pipeline |
| `public/flags/` | The 22 flags and the Arab League flag (copied by the pipeline from `flag-icons`) |
| `data/` | Hand-written settings the pipeline reads (see §6) |
| `scripts/` | The data pipeline (`npm run data`); `scripts/.cache/` holds downloads and is not committed |
| `reports/` | `data-report.md` (what the data contains and what's missing) and `blurbs-review.md` |
| `tests/` | The automated checks |

## 6. Changing things

Most changes are made in `data/`. Then run the pipeline and the tests:

```bash
npm run data
```

```bash
npm test
```

The first run downloads about 250 MB and takes 10–20 minutes; later runs reuse the downloads.

| To change… | Edit |
|---|---|
| A blurb (info box) | `data/blurbs.json`. Set `"reviewed": true` once it has been checked |
| A place's displayed name, or extra accepted spellings | `data/name-overrides.json` (cities), `data/subdivision-overrides.json` (subdivisions), `data/extra-aliases.json` (countries) |
| Names that should never be accepted (too vague) | `data/alias-rules.json` |
| Which capital counts in the Capitals game | `data/capitals.json` |
| A border rule (merging areas, islands) | `data/map-edits.json`. Its `checks` must still pass |
| Where a country's subdivisions come from | `data/subdivision-sources.json` |
| Palestine's 1945 sub-districts (names, seats, tracing) | `data/palestine-mandate.json` |
| A composite population (Palestine) | `data/population-overrides.json` |
| Arabic names taken from OpenStreetMap | `data/osm-names-review.json` (corrections), then run `node scripts/tools/osm-names-match.js` |
| Which cities are included, and cities left out by hand | `data/city-rules.json` |
| Any interface text, in either language | `src/i18n.js` |
| Colours of the globe | `src/theme.js`; page colours are at the top of `src/styles.css` |

To add new blurbs in bulk, write them to a JSON file and merge them in. Existing blurbs are never overwritten:

```bash
python3 scripts/tools/merge-blurbs.py my-new-blurbs.json
```

### Arabic names from OpenStreetMap

About 1,100 cities had no Arabic name in GeoNames or Wikidata. `scripts/tools/osm-names-download.js` looked up the places around
them on OpenStreetMap, and `scripts/tools/osm-names-match.js` picked the names: only where the English names match as well
and the Arabic consonants fit. The result is `data/osm-arabic-names.json` (read by `06-cities.js`), and the list to look over is
`reports/osm-arabic-names.md`. Both tools are run by hand, not by `npm run data`.

### Cities from OpenStreetMap

GeoNames doesn't have every town, so about 660 cities come from OpenStreetMap: cities and towns with 5,000 people or more,
and some that the simplified borders had put outside their country. They are in `data/extra-cities.json`, which `06-cities.js` adds.
It was made by hand-run tools: `osm-towns-download.js`, `osm-towns-compare.js` (lists everything missing in
`reports/osm-missing-cities.md`) and `osm-towns-pick.js` in `scripts/tools/`. Corrections go in `data/osm-towns-review.json`.

### Small Saudi towns and villages

About 500 Saudi places in `data/saudi-villages.json` are villages from OpenStreetMap that likely have 500 people or more, judging by
WorldPop's population grid. Most have no population shown, because the estimates are rough. Hand-run tools in `scripts/tools/`, in this order:
`osm-villages-download.js`, `village-estimate.js`, `village-list.js` (writes `reports/saudi-villages.md`) and `village-pick.js`.
Corrections go in `data/saudi-villages-review.json`; `written` there holds English names that were written from the Arabic.

### The `/complete` command

Typing `/complete` in the answer box of any game fills in every answer as if it had been found (useful for
screenshots and videos). In the Cities game the filled-in answers are not saved: **Restart** or reloading the page
brings back the real progress. The command's text is set in `src/game/commands.js`.

## 7. How the map rules are applied

1. **Borders:** `scripts/03-borders.js` starts from Natural Earth's Saudi Arabia point-of-view edition
   and applies `data/map-edits.json`. Every rule has test points (e.g. "Laayoune must be in
   Morocco"), and the build stops if any of them fails.
2. **Palestine's sub-districts:** `scripts/03b-palestine-mandate.js` traces the 16 sub-districts of 1945 from the Wikimedia Commons map.
3. **Subdivisions:** `scripts/04-subdivisions.js` clips each country's subdivisions to the edited border
   and fills every gap, so the subdivisions exactly cover the country.
4. **Cities:** `scripts/06-cities.js` places each city by point-in-polygon on the edited map, not by GeoNames' country codes.

## 8. Known gaps

- **Missing figures:** 63 subdivisions have no population figure, and 3 have no seat (Bahrain's Northern and
  Southern governorates, and Qatar's Al Daayen). Wikidata has no figure for them. The list is in `reports/data-report.md`,
  and corrections go in `data/subdivision-overrides.json`.
- **Algeria:** it has 69 wilayas under Law 26-06 (2026), but complete boundaries exist only for 58, which is what the site uses.
  It can be updated once OpenStreetMap has all 69.
- **Small villages:** about 560 small places have no Arabic name in the sources. They can still be answered in Latin script,
  and the city editor (§9) lists them, with suggestions for some.
- **Settlements:** West Bank and Golan settlements are left out of the cities game: those that Wikidata labels as settlements, and 52 more listed by hand
  in `data/city-rules.json` (`excludeCities`).
- **Population years:** some countries' figures are years old (e.g. Saudi Arabia 2018), because that is the dated figure
  Wikidata marks as preferred. Most city figures have no year; these are shown as approximate.
- **Palestine's sub-districts:** the 1945 lines are traced from a map image, so they are accurate to about a kilometre.

## 9. Accounts and the locked games

- **Server code:** `server/` (accounts, saved cities, master menu), connected to addresses in `functions/`. Page code: `src/account/`.
- **Names:** two accounts can't share a name, also when only the spelling differs (`Sara` / `s-a-r-a`, `أحمد` / `احمد`).
- **Passwords** never reach the server. The browser turns them into a code, and the database keeps only a salted hash of it.
- **Master account:** it is called `Areeb` (`src/account/names.js`). It is made, or given a new password, on `/setup`,
  which works only while the secret `SETUP_CODE` is set in Cloudflare. Remove that secret when you don't need the page.
- **Master menu:** `/admin` gives accounts free access to the whole-world games, removes it, and sets temporary passwords.
- **City editor:** `/admin-cities` (master account, linked from the master menu) searches all cities, changes their names, accepted
  spellings, population, position, subdivision and description, adds new ones, and removes cities from the Cities game (the list
  "Removed cities" can put them back). A removed city that is a capital stays in the Capitals game. The changes are kept in the database
  table `city_edits`, not in `public/data/`, and are put on top of the city files when a game opens (`src/game/city-edits.js`), so they
  need no redeploy and survive a data rebuild. They apply to the Cities and Capitals games.
- **The lock:** the whole-world data is served only to accounts with access. Every build hides the files in a folder with a
  random name (`scripts/lib/world-folder.js`). The same data is visible in this repository while it is public.
- **Payment (later):** the placeholder is `locked.html`. When a payment succeeds, the server should set the account's
  `world` to 1 and `world_by` to `paid`.

## 10. Setting up accounts on Cloudflare (once)

1. **Storage & databases → D1 SQL Database → Create**, name it `arab-geo-games`. (The tables are made automatically.)
2. **Workers & Pages → arab-geo-games → Settings → Bindings → Add → D1 database:** variable name `DB`, database `arab-geo-games`.
3. **Settings → Variables and secrets → Add**, type **Secret**, name `SETUP_CODE`, value: a long code only you know (12 characters or more).
4. Redeploy (push a commit, or **Deployments → Retry**), then open `/setup` on the site and make the master account.

## 11. Licences

Code: yours. Data and assets come from open sources, each under its own licence; see `credits.html`.
The main ones are Natural Earth (public domain), GeoNames (CC BY 4.0), Wikidata (CC0),
OpenStreetMap (ODbL), geoBoundaries (per country), the 1945 Palestine map (CC BY-SA 3.0),
flag-icons (MIT) and the Cairo font (OFL).
