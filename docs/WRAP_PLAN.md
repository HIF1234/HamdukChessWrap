# Hamduk Chess Wrap 2026 — build plan for Claude Code

**Repo:** `HIF1234/HamdukChessWrap` (audited at commit `f146165`, branch `main`)
**Live:** https://wrap.chess.hamduk.com.ng (Next.js on Vercel, synced from v0.app)
**Related:** https://chess.hamduk.com.ng (main site) and https://play.chess.hamduk.com.ng (play app, repo `HIF1234/hamduk-chess-platform`, audited at `184c46d`)
**Owner:** Amisu (Hamduk Chess)
**Prepared:** 2 December 2026

> **For Claude Code:** read this whole file before writing code. Work on a branch, one phase at a time, and open a PR per phase with screenshots. Don't push to `main` and don't change the Supabase schema without asking. Line numbers below refer to commit `f146165` and may drift.

---

## 0. What we're building

One generated dataset, two ways to see it, three platforms:

1. **The Wrap (short version).** A Spotify-Wrapped-style story: 12–15 full-screen cards, about 90 seconds, tap through, ends with a summary card people screenshot and share on WhatsApp/Instagram.
2. **Year in Review (comprehensive version).** A long, scrollable report with chapters and charts: everything the data supports, printable to PDF for coaches and schools.
3. **Platforms:** Chess.com, Lichess and **Hamduk Chess** (new, the third option).
4. **Try Hamduk Chess:** the play app is promoted inside the experience: a "your Hamduk bot twin" card, the outro, the Year in Review coaching chapter and a landing-page section.

Today the app already has a "simple / comprehensive" switch, but both are the same slide deck (comprehensive = 26 slides × 6 s ≈ 2.6 minutes of auto-advancing slides). Depth doesn't work in that format, which is why the comprehensive version becomes a real report.

**Several headline numbers are currently wrong** (move counts, current rating for Lichess users, rating gains, game links). Fix the data layer first (Phase 1) before building new screens on top of it.

---

## 1. What exists today (audit)

### Stack
- Next.js 16.0.10, React 19.2, TypeScript, Tailwind CSS 4, shadcn/ui (new-york), framer-motion, recharts 2.15, chess.js 1.4, lucide-react, sonner, `@vercel/analytics`, `@supabase/ssr` + `@supabase/supabase-js`. Package manager: pnpm.
- Stockfish (WASM) served from `public/engine/` and run in a Web Worker (`lib/engine-analysis.ts`).
- Fonts: Geist via `next/font/google` (build-time fetch from Google).

### Structure
| Path | What it does |
|---|---|
| `app/page.tsx` | Client page: landing, form, error, renders `WrapPreview` when data exists. Reads `?id=` to load a saved wrap. |
| `components/username-input.tsx` | Username field, Chess.com/Lichess toggle, Coach/Roast toggle, Simple/Comprehensive toggle. |
| `components/wrap-preview.tsx` | Story player (progress bars, 6 s auto-advance, tap zones, music, mode switch). 26 slides, each tagged `tier: "simple"` or `tier: "comprehensive"`. |
| `components/slides/*` | 26 slide components. |
| `components/landing-hero.tsx`, `features-grid.tsx`, `comparison-section.tsx` | Landing sections. |
| `lib/chess-api.ts` (1,647 lines) | Fetching (Chess.com monthly archives, Lichess NDJSON), every statistic, highlights, achievements, rule-based "AI insights", Supabase save/load. |
| `lib/pgn-analysis.ts` | chess.js pass over every PGN: captures, checks, en passant, underpromotions, missed mate-in-1, castling, draw types, pawn structure. |
| `lib/engine-analysis.ts` | Stockfish depth-10 evaluation over a sampled set of positions from up to 12 games. |
| `lib/types.ts` | `ChessGame`, `ChessWrapData`, etc. |
| `lib/constants.ts` | `WRAP_YEAR = 2026`. |
| `lib/eco-codes.json` | 496 ECO → opening-name entries (e.g. `B90 → "Sicilian Defense: Najdorf Variation"`). |

### Data flow
Browser fetches games directly from Chess.com / Lichess → `generateChessWrap()` computes everything client-side → `saveChessWrap()` inserts `{username, platform, narration_mode, data}` into Supabase table `chess_wraps` → URL becomes `?id=<uuid>` for sharing.

Keep fetching Chess.com and Lichess from the browser: it spreads their rate limits across each user's own IP.

### v0 sync
The README says the repo stays in sync with a v0.app chat. Decide before starting (see §11): if Claude Code takes over, stop editing in v0, or v0 pushes may conflict with this work.

---

## 2. Bugs to fix first (all verified in code)

| # | Where | Problem | Fix |
|---|---|---|---|
| 1 | `lib/chess-api.ts:76`, `:370` | `moveCount = (pgn.match(/\d+\./g) \|\| []).length` counts every `digits + dot` in the whole PGN: header dates (`[Date "2026.01.03"]`), black move numbers (`1...`) and clock decimals (`{[%clk 0:02:59.9]}`). Counts are inflated. | Parse each PGN **once** with chess.js; store `plies = history.length`, `moves = ceil(plies / 2)`. |
| 2 | `lib/chess-api.ts:677–707` | `fastestWin`, `longestGame`, `shortestGame` split the full PGN on `/\d+\./`: same inflation. | Use `plies` from #1. |
| 3 | `lib/chess-api.ts:1549–1559` (`analyzePlaystyle`) | Average length and `shortGames` count space-separated tokens of the full PGN (headers + clocks), so almost no game is "short" and `aggressiveScore` is meaningless (the playstyle slide papers over it by defaulting to 50). | Rebuild playstyle metrics from real plies, captures and checks (see §7). |
| 4 | `generateChessWrap` (`:1481`) and Lichess fetch (`:327`) | Lichess exports newest game first by default, and nothing sorts the games. Result: `currentRating` (`:622`, last array element) is the player's **oldest** rating; monthly activity (`:1244`) comes out December → January; `dateRange` (`:1536`) is reversed; comeback/tilt (`:473–525`) read the sequence backwards. | Sort every platform's games ascending by date right after normalising (or request `sort=dateAsc`). Never rely on API order. |
| 5 | `:709–714`, `:160–171`, `components/wrap-preview.tsx:277–280` | Rating stats mix time controls: `biggestRatingGain` diffs consecutive games across bullet/blitz/rapid (switching from bullet 1100 to blitz 1450 counts as +350); start/end/gain take the first and last game of any time control. | All rating stats per time control. "Main rating" = the most-played time control. |
| 6 | `generateHighlights` (`:1368–1420`) | Builds `https://www.chess.com/game/live/${id}` for any id without "http", so **every Lichess highlight links to a wrong Chess.com page**. | Each platform normaliser sets `gameUrl` (Chess.com `game.url`; Lichess `https://lichess.org/{id}`; Hamduk `https://play.chess.hamduk.com.ng/play/{id}`). |
| 7 | `:60–66`, `:89` | Chess.com result is `pgn.includes("1-0")`; termination is "checkmate" if the PGN contains that word, otherwise "resignation" (so timeouts, abandons and draws by repetition are all wrong). | Use `game.white.result` / `game.black.result` codes: `win, checkmated, resigned, timeout, abandoned, agreed, repetition, stalemate, insufficient, 50move, timevsinsufficient, lose` (+ variant codes). Same field powers the "how you won" stats. |
| 8 | `lib/chess-api.ts:27` | `createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, …)` runs at import; `@supabase/ssr` throws when the env vars are missing (fresh clone, preview without env). | Create the client lazily behind an env check; if Supabase isn't configured, the wrap still works and sharing is disabled with a clear message. |
| 9 | `app/page.tsx:43–45` | If `saveChessWrap` fails, the error lands in the same `catch`, so the user sees "An error occurred" even though their wrap was computed. | Show the wrap regardless; retry the save in the background; only the share link depends on it. |
| 10 | `components/wrap-preview.tsx:322` | "Share Your Year" button has no `onClick`. | Wire it (see §3.1 share). |
| 11 | `components/slides/share-slide.tsx` | Uses `useToast`, but no `<Toaster />` is mounted anywhere, so "Link copied" never appears. | Mount sonner's `<Toaster />` in `app/layout.tsx` and use `toast()`. |
| 12 | `next.config.mjs` | `typescript.ignoreBuildErrors: true` ships type errors silently. | Add `"typecheck": "tsc --noEmit"`; turn the flag off once Phase 1 compiles. |
| 13 | `app/page.tsx` | `useSearchParams()` in a page with no `<Suspense>` boundary (Next 15+ wants one on prerendered pages). | Wrap it, or move share pages to `/w/[id]` (§3.3), which removes the need. |
| 14 | `isGambit` (`:447–464`) | Every ECO `C3x–C5x` counts as a gambit (Italian, Scotch, Petrov, Two Knights…), plus keywords like "declined". Gambit stats are inflated. | Name contains "Gambit" (accepted or declined tracked separately), or a curated ECO list. |
| 15 | Lichess fetch `:328` | `max=500` silently truncates heavy players' years. | Raise the cap (e.g. 2,000), stream NDJSON with progress, set `coverage.capped = true` and say so in the UI when hit. |
| 16 | Chess.com fetch `:44–105` | Requests all 12 months whether or not they exist; profile fetched twice (existence check + `fetchChessDotComProfile`). | Call `/pub/player/{u}/games/archives` once, request only that year's months, **serially** (parallel requests can get 429). |
| 17 | Dead code | `calculateAchievements` (`:528`), `calculatePerformanceHighlights` (`:1029`, contains `estimateGameDuration`, which assumes 30 s per bullet move, so a 40-move bullet game would "last" 20 minutes), `extractMoveCount` (`:1120`), duplicate `getOpeningName`/`getOpeningFromEco`, unused `<audio id="ambient-chess">` in `app/page.tsx`. | Delete. |
| 18 | Copy honesty | Landing says "Powered by Advanced Chess AI" / "AI-powered insights", but `generateAIInsights` is rule-based. `comparison-section.tsx` advertises Global Leaderboards, Rival Comparison and Club Rankings with "Explore Now" that goes nowhere. | Relabel ("coach notes"), or add a real LLM step (Phase 5). Remove features that don't exist. |
| 19 | `app/privacy/page.tsx` | Mentions only Chess.com/Lichess; contact is "hamdukchess.vercel.app". | Add Hamduk Chess as a data source; contact `info.chess@hamduk.com.ng`. |

---

## 3. Product spec

### 3.1 The Wrap (short version)

**Format**
- 9:16 cards, full-screen on phones; on desktop a centred phone-sized frame (max ~430 px wide) on a blurred colour field.
- Auto-advance about 6–7 s per card; tap right/left; hold to pause; swipe; keyboard ← → and space; mute; close.
- Segmented progress bar at the top. Cards **hide themselves** when their data is missing: never show `0`, `NaN` or "Unknown Opening".
- Coach / Roast narration stays. Roast copy must be kid-safe: tease the chess, never the person.

**Cards** (in order)

| # | Card | Data | Example copy (coach mode) | Show when |
|---|---|---|---|---|
| 1 | Intro | username, year | "Amisu, your 2026 on the board is ready." | always |
| 2 | Games played | total games, total moves, real time at the board | "You sat down for 1,284 games. That's 41,906 moves and about 212 hours on the clock." | always |
| 3 | Your sound (time control) | share per time control | "Blitz was your sound this year: 61% of your games." | ≥ 1 game |
| 4 | Top 5 openings | opening families, games | Ranked list, like Top Artists | has PGN/ECO |
| 5 | Your #1 opening | name, games, win %, first moves | "Sicilian Defense, 214 times. 1. e4 c5 2. Nf3 d6 lives in your fingers." Use the real first moves as giant background type. | has PGN/ECO |
| 6 | Rating journey | main time control start → end, peak + date | "1,412 → 1,596 in blitz. Peak 1,633 on 14 August." | ≥ 10 rated games in main TC |
| 7 | When you play | hour + weekday distribution | "Night owl: 58% of your games started after 8 pm." | ≥ 20 games |
| 8 | Your rival | most-played opponent, W-L-D; nemesis if worst record over ≥ 3 games | "Your rival: tunde_k. 14 games, 7–5–2." | rival has ≥ 3 games |
| 9 | Biggest scalp | highest-rated opponent beaten + link | "You beat a 2,104 in 31 moves." | ≥ 1 win |
| 10 | Streaks | longest win streak, longest daily streak | "9 wins in a row. 17 days straight at the board." | always |
| 11 | How you win | endings breakdown | "37 of your wins came on time. Bullet menace." | endings known |
| 12 | Chess personality | archetype from rules (§7.4) | "The Third Mainland Sprinter: long games, late nights, never gives up." Small print explains the rule. | always |
| 13 | **Your Hamduk bot twin** | nearest Hamduk bot to main rating | "Your rating twin is Mama Cass (1400) from Port Harcourt: patient and dangerous. Think you can beat her?" Button: **Play Mama Cass** | always (promo, §5) |
| 14 | Summary card | 4 stats + Top openings + Top rivals (or Top time controls) | The screenshot card | always |
| 15 | Outro | | "That's the short version." Buttons: **See your Year in Review**, **Replay**, **Play on Hamduk Chess** | always |

**Share**
- Summary card exports as a 1080×1920 PNG. Two options: client-side `html-to-image` (simple), or server-side `next/og` `ImageResponse` (more reliable on iOS, and reusable for link previews). Prefer server-side (see §3.3).
- Share button: Web Share API with the PNG + link where supported, otherwise copy link + toast.

### 3.2 Year in Review (comprehensive version)

**Format:** one long page; chapter index (sticky sidebar on desktop, horizontal chips on mobile); deep links like `/w/{id}/review#openings`; **Save as PDF** via a print stylesheet; recharts loaded only on this page.

| Chapter | Contents |
|---|---|
| Overview | Player card (username, platform, country, title, member since); games, W/D/L donut, win %, hours, moves, active days, longest daily streak, rated vs casual. |
| Rating | Line chart per time control (toggle); start, end, peak (with date), low; biggest single-game gain and loss per TC; best and worst week. |
| Activity | 365-day calendar heatmap; games per month (stacked W/D/L); hour of day; day of week; most active day; quietest month; milestone games (100th, 500th, 1,000th with dates). |
| Time controls | Table per TC: games, W/D/L, win %, average and peak rating, average length, time spent. |
| Openings | Top 10 as White and as Black (games, W/D/L bar, win %); first-move breakdown; best and worst openings (min 5 games); gambit usage (fixed logic); ECO family spread A–E. |
| Colours | White vs Black record. |
| Opponents | Rival, nemesis, favourite victim, highest-rated faced and beaten, biggest upset win and loss, unique opponents, revenge wins. |
| Game quality | Accuracy, ACPL, blunders/mistakes/inaccuracies. Always show the sample size and label Stockfish numbers "estimated from N games"; Chess.com Game Review accuracy shown separately as real. |
| Tactics and endings | Captures, checks, en passant, underpromotions, castling side and average castling move, uncastled games, how games ended (wins/losses/draws by method), fastest checkmate, missed mate-in-1 (yours and opponents'). |
| Highlights | Best win, fastest win, longest game, biggest upset, each with a link to the game. |
| Badges | Achievements with the date earned. |
| Coach's plan | Strengths, weaknesses, tips, the 4-week plan, each item linked to the matching Hamduk Chess trainer (puzzles, openings, endgames, AI coach). |

Empty and partial states: a chapter with no data says why in one line ("Openings need full game records. Hamduk Chess wraps get them once the wrap endpoint ships.") instead of disappearing silently.

### 3.3 Flow and URLs
- Landing → username + platform → **loading screen with real progress** ("Fetching March… 412 games… finding your nemesis…") → The Wrap → outro → Year in Review.
- Share pages: `/w/{id}` (The Wrap) and `/w/{id}/review`. Keep `/?id=` working with a redirect.
- `/w/[id]` is a server route: `generateMetadata` + `opengraph-image.tsx` render the player's summary card, so links pasted into WhatsApp/X/Facebook show a rich preview. WhatsApp is the main sharing channel for this audience, so this matters.
- `/w/demo`: a clearly labelled sample player so anyone can try it without an account. The same data powers a live preview on the landing page.
- **Don't block the Wrap on Stockfish.** Build the wrap without engine stats, start the story, run the engine sample in a worker in the background, then patch the saved wrap. The Game quality chapter shows "analysing…" until it lands.

---

## 4. Hamduk Chess as the third platform

### 4.1 What the play platform exposes today (checked in `hamduk-chess-platform` @ `184c46d`)

**Public profile: works today, no key needed**
`GET https://play.chess.hamduk.com.ng/api/app/v1/profile/{username}`
(route `src/routes/api/app/v1/profile.$username.ts` → `getProfileByUsername` in `src/lib/profile.functions.ts`)

```jsonc
{
  "profile": {
    "id": "uuid", "username": "amisu", "country": "NG", "rating": 1450,
    "games_played": 87, "wins": 45, "losses": 35, "draws": 7,
    "created_at": "2026-06-02T…"
  },
  "rank": 12,                       // global rank by rating
  "games": [                        // last 20, newest first
    {
      "id": "uuid", "color": "white", "opponent": "tunde_k", "opponentRating": 1388,
      "outcome": "win",             // win | loss | draw | ongoing
      "timeControl": "3+0", "endReason": "checkmate", "ply": 57,
      "createdAt": "…", "endedAt": "…"
    }
  ]
}
```

Notes:
- Unknown username → **HTTP 200 with `profile: null`**, not 404.
- Usernames are letters, digits and underscores (1–64 characters). The lookup is an exact, case-sensitive match, and the availability check lowercases names (`checkUsernameAvailable` in `src/lib/username.functions.ts`), so lowercase the input and confirm usernames are stored lowercase.
- Limits: last 20 games only, no PGN, no per-game rating, no rated flag. Skip `outcome: "ongoing"`.
- **No CORS headers** on `/api/app/v1/*` → call it from a Next.js route handler, not the browser.
- Rate limit: 120 requests/min per IP for anonymous callers (`src/lib/app-api.server.ts`). Calls from the wrap's server route all come from Vercel's IPs, so many users can end up sharing one bucket: cache responses (`next: { revalidate: 600 }`) and handle 429 with a friendly retry message.
- The play site's `robots.txt` disallows `/api/` for crawlers. That's fine for Hamduk's own server calling Hamduk's own API.

**Not suitable**
- `GET /api/public/v1/users/{username}/games` needs an org API key (`games:read`), only returns users linked to that org, caps at 100 games and has no date filter.
- Querying the platform's Supabase directly: `public.games` is readable by anon and `public.profiles` exposes only an allowlist of columns, but tying the wrap to the platform's internal schema is brittle. Use an endpoint.

**Useful platform facts**
- `public.games` columns: `pgn, ply, time_control, initial_sec, increment_sec, variant, rated, status, result (white|black|draw), end_reason, white_rating_before, black_rating_before, white_rating_delta, black_rating_delta, time_white_ms, time_black_ms, created_at, ended_at`.
- Bot games live in a separate `bot_games` table (owner-only row-level security).
- Time controls (`src/lib/time-controls.ts`): `1+0`, `2+1` bullet; `3+0`, `3+2`, `5+0` blitz; `10+0`, `15+10` rapid; `30+0` classical. Correspondence is separate.
- End reasons seen in code: `checkmate, resignation, stalemate, agreement, draw, flag, timeout, abandoned, disconnect, abort, first_move_timeout`. Exclude aborted games.
- Links: game `https://play.chess.hamduk.com.ng/play/{gameId}`, profile `/profile/{username}`, bot `/play/bot?bot={botId}` (the route validates the id).
- The platform's first database migration is dated 24 May 2026, so profile lifetime totals are effectively 2026 totals (confirm with Amisu).

### 4.2 Plan A: ship now with the profile endpoint ("starter wrap")
- Add `Platform = "hamduk"`; third chip on the form: **Hamduk Chess** with a small "Africa first" tag.
- `app/api/hamduk/[username]/route.ts` (server): validate and lowercase the username → fetch the profile endpoint → normalise to `ChessGame[]` → return with
  `coverage = { source: "recent-sample", gamesInSample: n, seasonTotalGames: profile.games_played, hasPgn: false, hasRatingHistory: false }`.
- Headline numbers (games, W/D/L, win %, rating, global rank, member since) come from the profile totals. Time-control mix, rival, habits and endings come from the 20-game sample and are labelled "from your last 20 games".
- Extra card for Hamduk players: "#12 on the Hamduk Chess leaderboard".
- Cards and chapters that need PGN (openings, tactics, rating chart) are skipped. The outro says: "Your full Hamduk wrap unlocks as you play more. Play your next game."

### 4.3 Plan B: full Hamduk wraps (one new endpoint on the play platform)
Add to `hamduk-chess-platform`: `GET /api/app/v1/wrap/{username}?year=2026&cursor=…`
- Returns profile (username, country, created_at), global rank, per-time-control ratings from `ratings`, and every `completed` game of that year where the player is White or Black: `id, created_at, ended_at, time_control, initial_sec, increment_sec, variant, rated, result, end_reason, ply, pgn`, both usernames, and `*_rating_before` / `*_rating_delta`.
- Paginate (e.g. 500 games per page with a cursor); cache with Redis or `s-maxage`.
- **Privacy gate (Amisu decides, §11):** the platform has school/club accounts with guardian links (`club.guardian_links`) and club profiles default to `members_only` (`club.profile_visibility`). Recommendation: serve a public wrap only for players whose public profile is visible and who have no guardian link, unless the player opts in while signed in. Include bot games only when the player is signed in.
- The wrap's route handler tries Plan B first and falls back to Plan A on 404, so the wrap can ship before the platform change.
- Unlocks for Hamduk players: openings, tactics, real rating graph (from `rating_before`/`delta`), real durations and, when signed in, "your most-played Hamduk bot".

---

## 5. Promoting Hamduk Chess ("for people to try out")

Facts from the live play site (2 Dec 2026): tagline **"Play chess, Africa first."**; play as a guest with no sign-up; challenge a friend with a WhatsApp link; 53,000+ puzzles; after a game the coach listens to your reasoning in English or Pidgin; 13 Nigerian bots; **Free** (5 bots, 20 puzzles a day), **Hamduk Plus** ₦2,500 / 30 days, **Hamduk Gold** ₦7,000 / 30 days, no auto-renew.

**Where it appears**
1. **Landing section** "Play chess, Africa first": bot roster strip (portrait, name, rating, hometown) + **Play now, no sign-up**.
2. **Bot twin card** in The Wrap (card 13).
3. **Outro** button **Play on Hamduk Chess**.
4. **Year in Review → Coach's plan**: each weakness links to the matching trainer (`/puzzles`, `/openings`, `/endgame`, `/learn`, AI coach for Gold).
5. Chess.com / Lichess users get "Bring your game home: try the Nigerian bots" copy; Hamduk users get "Play 30 more games and come back for the full wrap".

Keep it to these spots. The wrap is the gift; the promo shouldn't get in its way.

**Bot twin logic.** Mirror `nearestBot(rating, tier)` from `src/lib/bot-personas.ts`: pick the bot closest to the player's main rating. If the twin is Plus-only, show a small "Plus" tag and offer the strongest free bot as a warm-up.

| id | Name | Hometown | Rating | Tier | Catchphrase |
|---|---|---|---|---|---|
| `army_legend` | Army Legend | Abeokuta | 500 | free | Still learning the pieces |
| `agbero` | Agbero | Lagos Island | 800 | free | Street smart, chess dumb |
| `iyaamala` | Iyaamala | Ibadan | 1000 | free | Plays by feeling |
| `baba_ijebu` | Baba Ijebu | Ijebu-Ode | 1200 | free | Lucky but tricky |
| `mama_cass` | Mama Cass | Port Harcourt | 1400 | free | Patient and dangerous |
| `area_father` | Area Father | Mushin, Lagos | 1600 | plus | Controls the street |
| `zobo_master` | Zobo Master | Kano | 1800 | plus | Calculated cool |
| `third_mainland` | Third Mainland | Lagos Mainland | 2000 | plus | Long game thinker |
| `eko_atlantic` | Eko Atlantic | Eko Atlantic | 2200 | plus | Built different |
| `queen_amina` | Queen Amina | Zaria | 2400 | plus | Warrior queen |
| `obafemi` | Obafemi | Ile-Ife | 2600 | plus | The professor |
| `oduduwa` | Oduduwa | Ile-Ife | 2800 | plus | Ancient and wise |
| `naija_legend` | Naija Legend | Abuja | 3000 | plus | Unbeatable |

Better still: import these from a small shared JSON the platform exposes (e.g. `/api/app/v1/bots`) so names and ratings never drift. Until then, copy the table into `lib/hamduk.ts`.

**Measure it.** Add UTM tags to every link into the play app, e.g. `https://play.chess.hamduk.com.ng/play/bot?bot=mama_cass&utm_source=chesswrap&utm_medium=wrap&utm_campaign=wrap2026&utm_content=bot_twin`. Track Vercel Analytics custom events: `wrap_generated` (platform), `wrap_card_viewed` (card id), `summary_downloaded`, `wrap_shared`, `review_opened`, `hamduk_cta_clicked` (placement).

---

## 6. Design direction: Spotify-themed, still Hamduk

**Borrow the format, not the brand.** Take Wrapped's grammar: full-bleed story cards, ranked Top 5 lists, oversized numbers, colour-blocked cards, a closing summary card built to be screenshotted. Leave out Spotify's name, logo, signature green-on-black look and fonts. This is a commercial product, so copying another brand's identity is a trademark risk ("Hamduk Chess Wrap" as a name is fine). Not legal advice; check with a lawyer if in doubt.

**Palette (Lagos):** one pairing per card, each checked for WCAG AA contrast.

| Name | Hex | Pairs with |
|---|---|---|
| Danfo yellow | `#FFC20E` | true black `#000000` |
| Adire indigo | `#1D2A6E` | white, sky `#8FB3FF` |
| Zobo hibiscus | `#9E1B4F` | white, pink `#FFB3CB` |
| Naija green | `#008751` | white, Danfo yellow |
| Suya pepper | `#E4572E` | black or white (test both) |

Suggested landing hero: Danfo yellow background, black type, with a live sample Wrap playing in a phone frame beside the form, so the hero shows what people will actually get.

**Type**
- **Anybody** (variable width 50–150%) for headlines and numbers. Signature effect: big numbers count up while stretching from condensed to wide. Spend boldness here, keep the rest quiet.
- **Atkinson Hyperlegible Next** for body text: built for legibility, which suits young players on budget Android screens.
- Self-host with `@fontsource-variable/anybody` (import `wdth.css`) and `@fontsource-variable/atkinson-hyperlegible-next`. This removes the build-time Google Fonts fetch and loads faster on Nigerian networks.

**Voice:** sentence case, short, warm, Nigerian flavour. Optional Pidgin toggle (the play app already does English/Pidgin). No all-caps labels; buttons say exactly what happens ("Play Mama Cass", "Download card", "See your Year in Review").

**Motion and accessibility:** one entrance moment per card. With `prefers-reduced-motion`: no count-ups or stretching, and slower auto-advance or manual only. Visible focus states, `aria-live` announcing each card's title, a pause control, alt text on the summary image.

**Performance budget (mobile data):** landing JS ≤ ~200 KB gzipped; Stockfish worker loaded only when analysis starts; recharts only on the review page; no heavy images; test on a throttled low-end Android profile (4× CPU, slow 4G).

---

## 7. Data model and pipeline

### 7.1 Types (sketch)
```ts
export type Platform = "chess.com" | "lichess" | "hamduk"

export type EndMethod =
  | "checkmate" | "resignation" | "timeout" | "abandoned"
  | "stalemate" | "repetition" | "agreement" | "insufficient"
  | "fifty-move" | "timeout-vs-insufficient" | "other"

export interface ChessGame {
  // …existing fields, plus:
  plies?: number          // from chess.js, never from regex
  durationSec?: number    // real duration (see 7.2)
  endMethod?: EndMethod
  gameUrl: string
  variant: string         // "standard" | "chess960" | …
  ratingAfter?: number    // when the platform provides it
}

export interface DataCoverage {
  source: "full-season" | "recent-sample"
  gamesInSample: number
  seasonTotalGames: number
  hasPgn: boolean
  hasRatingHistory: boolean
  capped?: boolean        // hit the fetch cap
  note?: string
}

export interface ChessWrapData {
  schemaVersion: 2
  year: number
  generatedAt: string
  // …existing fields, plus:
  dailyActivity: { date: string; games: number; wins: number; losses: number; draws: number }[]
  endings: {
    wins: Partial<Record<EndMethod, number>>
    losses: Partial<Record<EndMethod, number>>
    draws: Partial<Record<EndMethod, number>>
  }
  timeOnBoard: { totalSec: number; measuredGames: number }
  mainTimeControl: TimeControl
  ratingByTimeControl: {
    timeControl: TimeControl; start: number; end: number
    peak: number; peakDate: string; low: number
    biggestGain: number; biggestLoss: number
  }[]
  openingFamilies: OpeningStats[]   // grouped by family, the text before ":" in the ECO name
  topOpeningLine?: string           // e.g. "1. e4 c5 2. Nf3 d6 3. d4"
  coverage: DataCoverage
  hamduk?: { rank: number | null; profileUrl: string }
}
```

### 7.2 Per-platform normalisation
- **Chess.com:** `/games/archives` → year's months, fetched serially. Result and ending from `white.result`/`black.result`. Duration = `end_time` − (`UTCDate` + `UTCTime` PGN headers) for live games; skip daily games. Real accuracy from `accuracies` when present. Variant from `rules`. `gameUrl = game.url`.
- **Lichess:** `/api/games/user/{u}?since&until&max=2000&pgnInJson=true&opening=true&accuracy=true` (or `sort=dateAsc`), streamed as NDJSON with progress. Duration = `lastMoveAt − createdAt`. Ending from `status` (`mate, resign, outoftime, timeout, draw, stalemate, …`). Anonymous opponents have no `user`; label them "Anonymous". Expect roughly 20–25 games a second for anonymous requests, so 2,000 games take over a minute: show progress.
- **Hamduk:** §4.2 / §4.3. Map `time_control` with the platform's table; `result` white/black/draw → win/loss/draw; ratings from `*_rating_before` + `*_rating_delta` (Plan B).
- All: drop aborted games; keep variants in totals but run openings, tactics and the engine only on `variant === "standard"`; **sort ascending by date**.

### 7.3 Pipeline
```
fetch (per platform) → normalise → filter → sort ascending
  → single chess.js pass per standard game (plies, first moves, tactical stats)
  → aggregate (pure: buildWrapData)
  → coach notes / personality
  → save (non-blocking)
  → background: Stockfish sample → patch saved wrap
```
- `buildWrapData(games, ctx, onProgress)` is pure and unit-tested; `generateChessWrap` only orchestrates fetching and saving.
- For 1,000+ games, run the chess.js pass in a Web Worker so the UI doesn't freeze.
- **Old share links must keep working:** wraps saved before this change lack the new fields and have dates as ISO strings. Add `reviveWrap(row.data)`, which converts dates back and fills defaults when `schemaVersion` is missing.
- Personality and bot twin are computed at render time from the data, so they work on old wraps too.

### 7.4 Chess personality (rules-based, explainable)
Pick one archetype from measurable traits and show the reason in small print. Example traits: night-share (games after 8 pm), bullet-share, average game length (plies), checks per game, gambit rate, draw rate, comeback rate, castling move. Name archetypes with Lagos/Hamduk flavour, e.g. "The Agbero Hustler" (bullet-heavy, wins on time), "The Third Mainland Planner" (long games, high draw resistance), "The Zobo Cool" (low blunder rate, steady rating), "The Night Market Gambler" (gambits plus late nights). Keep the set to 6–8 and make sure every player gets one.

### 7.5 Real coach narration (optional, Phase 5)
The play app already uses Google Gemini. Optionally add a server route that turns the computed stats into 3–4 lines of narration with a strict JSON schema, a kid-safe system prompt, a timeout and the current rule-based text as fallback. Never send PGNs or anything beyond aggregate stats.

---

## 8. Proposed file structure
```
app/
  layout.tsx                    fontsource fonts, <Toaster />, metadata
  page.tsx                      landing (server) + form (client island)
  w/[id]/page.tsx               The Wrap (server loads wrap, generateMetadata)
  w/[id]/review/page.tsx        Year in Review
  w/[id]/opengraph-image.tsx    summary card for link previews
  w/demo/…                      sample wrap
  api/hamduk/[username]/route.ts
  api/wraps/route.ts            optional: server-side save/read (service role)
lib/
  types.ts
  platforms/chesscom.ts         fetch + normalise
  platforms/lichess.ts
  platforms/hamduk.ts
  build-wrap.ts                 pure aggregation
  pgn.ts                        single chess.js pass + tactical stats
  engine-analysis.ts            keep
  hamduk.ts                     bots, URLs, nearestBot, UTM helper
  personality.ts
  demo-data.ts
  wrap-store.ts                 Supabase save/load + reviveWrap
components/
  landing/…
  loading/generation-screen.tsx
  wrap/story-player.tsx, wrap/cards/*.tsx, wrap/stretch-number.tsx, wrap/summary-card.tsx
  review/year-review.tsx, review/chapters/*.tsx, review/charts/*.tsx
```
After migration remove `components/wrap-preview.tsx`, `components/slides/*`, `landing-hero.tsx`, `features-grid.tsx`, `comparison-section.tsx`, `username-input.tsx`.

**Supabase:** check row-level security on `chess_wraps`. Today the browser inserts and reads with the anon key; make sure anon can't list every wrap (or move reads and writes behind `api/wraps`). Add `schema_version` to rows.

---

## 9. Phases and acceptance criteria

Release order is built for December timing: **ship Phases 0–2 plus Hamduk Plan A as the first release**, then the Year in Review, then Plan B.

**Phase 0: Setup (S)**
- Branch `wrap-v2`; `typecheck` script; Vitest for `lib/`; lazy Supabase client with env guard; `<Toaster />`; self-hosted fonts; `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `HAMDUK_API_BASE=https://play.chess.hamduk.com.ng`).
- ✅ `pnpm build` and `pnpm typecheck` pass on a clean checkout without Supabase env vars.

**Phase 1: Data correctness (M)**
- Fix bugs 1–7 and 14–17; platform normalisers; pure `buildWrapData`; `reviveWrap`.
- Test fixtures: one real Chess.com monthly archive JSON, one Lichess NDJSON export, one Hamduk profile response.
- ✅ Tests prove: move counts equal chess.js counts; games are ascending for every platform; rating stats are per time control; game links match their platform; endings come from result codes; an old saved wrap still renders.

**Phase 2: The Wrap (M–L)**
- Story player, cards 1–15, summary card PNG, share, loading screen with real progress, demo wrap.
- ✅ Works at 360×740, 390×844 and desktop; keyboard and swipe; reduced motion respected; empty cards hidden; PNG download works on Android Chrome and iOS Safari; Web Share with copy-link fallback.

**Phase 3: Year in Review (L)**
- All chapters, charts, print stylesheet, deep links.
- ✅ Every chapter renders for Chess.com, Lichess, Hamduk starter and demo data; partial-data states explain themselves; Lighthouse mobile performance ≥ 80; the printed PDF is readable.

**Phase 4: Hamduk Chess (S for Plan A, M for Plan B on the platform)**
- Route handler, coverage UI, bot twin card, landing promo section, UTM links, analytics events.
- ✅ A real Hamduk username produces a starter wrap; an unknown one shows "No Hamduk Chess player called X. Check the spelling or create a free account."; a 429 from the platform shows a retry message.

**Phase 5: Polish and launch (M)**
- `/w/[id]` pages with OG images, privacy and terms updates, Supabase RLS review, copy pass, error states, optional real narration (§7.5), turn off `ignoreBuildErrors`.

---

## 10. Testing checklist
- Accounts: heavy Chess.com blitz player; Lichess player with > 500 games in 2026; account with 0 games in 2026 (empty state); Chess960-heavy account; Hamduk player with < 20 games; Hamduk player with 0 games; non-existent username on each platform; username typed in a different case.
- Devices: low-end Android (Chrome, throttled), iPhone Safari, desktop Chrome/Firefox.
- Playwright screenshots of every card and every chapter for the demo wrap, attached to each PR.
- Manual spot check: for one real account, compare games played, W/D/L and peak rating against the platform's own stats page.

---

## 11. Decisions for Amisu (all decided, 4 December 2026)
1. **Plan B endpoint:** built. Every public play profile gets a full wrap; bot games are left out.
2. **Roast mode:** open to everyone. The wrap knows nothing about age or school; it checks the username exists and reads that account's public games, so every account is treated the same. Roast mode teases chess habits only (Terms §2).
3. **Season window:** 1 January to 31 December in the player's local time.
4. **v0:** scaffold only. All work now happens in Claude Code.
5. **Music:** an original highlife-style loop generated in the browser (Web Audio): no file to download, no licence question. On by default, with a mute button that is remembered.
6. **Pidgin toggle:** yes, for the AI Coach's take. The rest of the story stays in English.

---

## 12. Kickoff prompt for Claude Code
Put this file in the repo as `docs/WRAP_PLAN.md`, then paste:

```text
Read docs/WRAP_PLAN.md in full before doing anything.
We are working in HIF1234/HamdukChessWrap. Create a branch called wrap-v2.
Do Phase 0 and Phase 1 only. Fix the bugs listed in section 2 as you go,
add Vitest tests with fixtures as described, and keep the current UI working.
Do not push to main and do not change the Supabase schema without asking me.
When both phases pass `pnpm build`, `pnpm typecheck` and `pnpm test`,
open a PR with a summary of what changed and what is still to do.
```
Then, one phase at a time: "Now do Phase 2 from docs/WRAP_PLAN.md", and so on.

---

## Sources
- Chess.com Published-Data API (endpoints, game result codes, rate limits on parallel requests): https://www.chess.com/news/view/published-data-api
- Lichess API, export games of a user (parameters, sort order, streaming): https://lichess.org/api#tag/Games/operation/apiGamesUser
- Hamduk play platform code: `HIF1234/hamduk-chess-platform` — `src/routes/api/app/v1/profile.$username.ts`, `src/lib/profile.functions.ts`, `src/lib/app-api.server.ts`, `src/routes/api/public/v1/users.$username.games.ts`, `src/lib/bot-personas.ts`, `src/lib/time-controls.ts`, `supabase/migrations/`
- Live sites (2 Dec 2026): https://play.chess.hamduk.com.ng, https://chess.hamduk.com.ng, https://wrap.chess.hamduk.com.ng
