# Product inspiration for OpenFloorball

Research pass 2026-11-30. Observed live in Chrome 158 at 1440×1000 and 390×844: FotMob, Flashscore, NHL.com, NBA.com, MLB.com, WhoScored and [stats.innebandy.se](https://stats.innebandy.se/). [Sofascore](https://www.sofascore.com/) and [FBref](https://fbref.com/) blocked automation; Sofascore claims below come from its App Store notes and a hands-on review ("documented"). "Observed" means I loaded and inspected the page this session.

The incumbent has the data. On the surfaces inspected, it lacks the search palette, peeks, inline match drills, season-aware league hub and context rail below. That is the opening. In the sites I inspected, hover previews are rare; the winning pattern is click/tap-to-peek, with hover as an enhancement.

## 13 patterns worth copying

### 1. Match page as a tabbed hub

**Source:** [FotMob match](https://www.fotmob.com/matches/arsenal-vs-brentford/389pak) (observed); [NHL gamecenter](https://www.nhl.com/gamecenter/van-vs-bos/2026/11/29/2026020429) (observed).
**What:** One canonical route for live and finished games with tabs. FotMob has "‹ Matches", league/round, Follow, then Preview / Table / Head-to-Head. The Table tab renders the full league table inline, with both teams highlighted and chips for All / Home / Away / Last 5 / xG / Fixture difficulty; the tab is written into the URL (`#…:tab=table`). NHL repeats the shape with Summary / Box Score / Play-By-Play plus a linescore rail.
**Why:** "Where do they sit?" is the next question after the score. Answering it inline removes a back-button trip and makes every result link shareable.
**Effort / surface:** Medium for Summary + Table + H2H on existing standings/games; Large for stats and lineups (no player-match table today). → `/live/[source]/[id]`, promoted to the canonical match page.

### 2. Click/tap-to-peek player and team cards

**Source:** [Sofascore hands-on](https://with-bet.com/tools/stats/sofascore) (documented: click a player's circle, a panel opens with rating breakdown and pass map); [Sofascore App Store](https://apps.apple.com/gb/app/sofascore-live-sports-scores/id1176147574) (documented: tap a lineup player for season rating and key stats); [CheckLive case study](https://designwork.com.ua/en/work/service/checklive-2) (documented: hover popovers on the team-of-the-week formation); [NN/g tooltips](https://www.nngroup.com/articles/tooltip-guidelines/) (hover is mouse/keyboard only; vital info must not be tooltip-only).
**What:** One reusable peek card. Player: photo, club, position, season goals/assists/points, league rank. Team: crest, position, form, next match, top scorer, "open full page". Click/tap always opens it; pointer devices also get a ~300 ms hover; Esc and outside click close; the full page stays complete.
**Why:** Keeps table/list context, rewards curiosity and turns every name into a drilldown. Hover is the progressive layer, never the only path (touch and keyboard users).
**Effort / surface:** Medium. Season totals and team standing/form already exist; add one `/api/peek/*` plus one React island, reused in five places. → standings, rosters, top-scorer lists, lineups, search hits.

### 3. Command-palette search with facets and rich rows

**Source:** [FotMob](https://www.fotmob.com/) (observed): Ctrl K focuses search; All / Teams / Leagues / Players / Matches chips; grouped results with crests, league subtitles and match scores ("Arsenal 2–2 Man City · Yesterday · FT").
**What:** Keyboard-first dialog: one input, type facets, grouped sections, crest/photo, secondary line with league + season, match rows with score/date, recent and suggested items when empty.
**Why:** Known-item fans want two keystrokes; facet chips disambiguate "Arsenal" (Senior, W, U21, U18, Sarandi, Tula…). Today's box groups results but has no facets, images, scores, shortcut or pre-query suggestions.
**Effort / surface:** Small–Medium. `cmdk` and `command.tsx` are installed and `/api/search` exists; add `kind` filtering, images, Ctrl K and localStorage recents. → `src/components/search-box.tsx`, header, mobile search.

### 4. League hub: identity header, context bar, tabs, right rail

**Source:** [FotMob league](https://www.fotmob.com/leagues/47/overview/premier-league) (observed): crest + country, season dropdown, Follow, eight tabs, two-column body with a rail (Team of the Week, next fixtures). [Flashscore](https://www.flashscore.com/football/england/premier-league/) (observed) has the tab shape but wraps it in ads; NHL/NBA filter bars show the dense-context alternative.
**What:** Header (crest, country, season, follow), one tab row (Overview / Table / Fixtures / Stats / Teams / News), content + context rail at ≥1280 px. Rail: next round, top scorers, form, source. Mobile: scrollable tabs, card sections.
**Why:** The league is the primary browsing unit. A persistent season control stops stale stats, tabs prevent a 3,000 px scroll, and the rail uses wide screens without lengthening the main column.
**Effort / surface:** Medium. `/serie/[id]` already has table, results, leaders and next round; restructure into tabs and add `?season=`. → `/serie/[id]`, `/land/[id]`.

### 5. Player page depth: snapshot → form → career → context

**Source:** [FotMob player](https://www.fotmob.com/players/737066/erling-haaland) (observed: identity header, traits radar vs other forwards, career club table, per-competition tiles, filterable match log); [NHL player](https://www.nhl.com/player/connor-mcdavid-8478402) (observed: season and career strips with league-rank badges, Last 5 Games, Regular Season/Playoffs); [NBA player](https://www.nba.com/player/1629029/luka-doncic) (observed: hero, PPG/RPG/APG strip, Profile/Stats/Bio tabs, Last 5 Games, awards).
**What:** Identity + current-season tiles first; rank badges ("3rd in goals"); last-five game log; career table by season/club; competition splits. Radar only once the data supports it.
**Why:** Fans want a verdict ("is he good now?") before the archive. Rank badges make numbers meaningful, recent form serves fantasy/arguments, career gives legacy. This is the widest depth gap versus the incumbent.
**Effort / surface:** Medium for header, ranks and career (data in `playerCompetitionStat`); Large for a game log (no player-match table). → `/spelare/[id]`.

### 6. Sidebar for sections, directory for discovery, bottom bar for thumbs

**Source:** [FotMob mobile home](https://www.fotmob.com/) (observed: four-item bottom bar Matches / Leagues / News / More, date switcher, league-grouped collapsible cards); [Flashscore](https://www.flashscore.com/football/england/premier-league/) (observed: long country tree with "Show more (20)"); [NN/g mobile navigation](https://www.nngroup.com/articles/mobile-navigation-patterns/) (hamburger menus are least discoverable). See also `docs/navigation-research.md`.
**What:** Desktop sidebar keeps stable sections (Start, Live, Serier, Statistik, Spelare, Om) + the existing live count badge. Countries, genders and levels become facets on `/serier`, with pinned leagues and recents at the top. Mobile gets a fixed bottom bar (Home, Live, Serier, Search); the sidebar becomes "More".
**Why:** Mixing page links and filter presets creates two mental models and bloats the mobile sheet. Thumb-reachable Live is the strongest repeat-visit hook.
**Effort / surface:** Small–Medium (AppShell + `/serier` toolbar; shadcn sidebar already becomes a Sheet on mobile). → `src/components/app-shell.tsx`, `/serier`.

### 7. Leaderboard cards that drill into the full table

**Source:** [FotMob player stats](https://www.fotmob.com/leagues/47/stats/premier-league/players) (observed): grid of Top scorer / Assists / Goals+Assists / Rating / Minutes / physical cards, three rows each, chevron per card.
**What:** 6–9 metric cards on `/statistik` and the league overview; top three with photo/crest and value; card title is the metric; "See full table" deep link.
**Why:** Scannable, mobile-friendly, and avoids opening a 500-row table as the first impression. Each card is a natural share target and SEO page.
**Effort / surface:** Small–Medium (leader data already in `getCompetition`; add card grid + metric query). → `/statistik`, `/serie/[id]`, homepage.

### 8. Put form and stakes inside the standings table

**Source:** [FotMob league table](https://www.fotmob.com/leagues/47/overview/premier-league) (observed: W/D/L chips per row, green/blue/red left strips + legend); [MLB standings](https://www.mlb.com/standings/) (observed: division groups, clinch markers, Standard/Expanded toggle).
**What:** Add a last-five form column to the standings (replace the separate form table), colour the left edge by qualification/relegation zone with a legend, group by division/phase where relevant, and on mobile collapse to # / Team / PL / GD / PTS with "See more".
**Why:** Form is the second question after position; zone colour explains the stakes at a glance. Removing the duplicate form table shortens the league page.
**Effort / surface:** Small (form can be computed from the games `getCompetition` already returns; zone logic partly exists via level/rank). → `src/components/standings-table.tsx`, `/serie/[id]`.

### 9. One season/context selector that scopes every widget

**Source:** [FotMob league](https://www.fotmob.com/leagues/47/overview/premier-league) (observed season dropdown); [NHL stats](https://www.nhl.com/stats/skaters) (observed By Season / By Game / All-Time); [NBA stats](https://www.nba.com/stats/players/traditional) (observed Season, Season Type, Per Mode, Season Segment); [MLB standings](https://www.mlb.com/standings/) (observed date picker).
**What:** A context bar per surface: season, stage (regular/playoffs), split (home/away/last 5), rate (total/per game/per 90). Store in the URL; keep it across tabs.
**Why:** Stats sites are historical products. One control must scope table, leaders and fixtures, and the URL must survive Back, refresh and sharing.
**Effort / surface:** Medium (queries hard-code the latest season; add `?season=` and season labels to `getCompetition`/`getTeam`). → league hub, `/statistik`, team and player pages.

### 10. Comparison as a first-class mode

**Source:** [WhoScored statistics](https://www.whoscored.com/statistics) (observed: Comparison is a top-level tab next to Detailed League Statistics and All Team Statistics); [Sofascore App Store](https://apps.apple.com/gb/app/sofascore-live-sports-scores/id1176147574) (documented: compare players, teams and seasons); [FotMob match](https://www.fotmob.com/matches/arsenal-vs-brentford/389pak) (observed: rail compares two players' rating, goals, xG, assists and matches).
**What:** Select 2–4 players or two teams; side-by-side rows; bold the better value; URL-encoded selection; entry points from player pages, stat tables and match previews.
**Why:** Fans argue, and the comparison is the artifact they share. The incumbent has none; this is a cheap differentiator with data we hold.
**Effort / surface:** Medium (stat queries exist; build selection state and layout). → `/statistik`, `/spelare/[id]`, match preview.

### 11. Team hub with fixture difficulty and a mini table

**Source:** [FotMob team](https://www.fotmob.com/teams/9825/overview/arsenal) (observed: tabs, form, next match, mini league table with form, "Fixture difficulty — next 3", fixture rail); [NHL gamecenter](https://www.nhl.com/gamecenter/van-vs-bos/2026/11/29/2026020429) (observed: three stars, linescore, shots by period in the rail).
**What:** Team header + tabs (Overview / Squad / Fixtures / Stats); season snapshot (record, home/away, goals for/against); next 3–5 with difficulty chips from opponent position; mini table centred on the team; squad grouped by position.
**Why:** The team page is the fan's home. Fixture difficulty is a repeat-visit hook and gives meaning to the next matches without opening the league table.
**Effort / surface:** Medium (standings + games exist; add difficulty calculation and layout). → `/lag/[competition]/[team]`.

### 12. Sticky score bar, explicit back pill, shareable section state

**Source:** [FotMob match](https://www.fotmob.com/matches/arsenal-vs-brentford/389pak) (observed "‹ Matches", score block, tabs); [NHL gamecenter](https://www.nhl.com/gamecenter/van-vs-bos/2026/11/29/2026020429) (observed score header above Summary/Box Score/Play-By-Play); [Sofascore hands-on](https://with-bet.com/tools/stats/sofascore) (documented: Lineups / Statistics / Standings / H2H / Media tabs under the score).
**What:** After scroll, a compact sticky bar with both teams, score, period/clock and live dot; a "‹ {league}" back link; share button; active tab in the URL.
**Why:** Most match traffic arrives from search, notifications or shared links. Without a parent link, Back is the only way out; live viewers scroll and lose the score.
**Effort / surface:** Small–Medium. → match page.

### 13. Column groups and a glossary for dense tables

**Source:** [NHL stats](https://www.nhl.com/stats/skaters) (observed: Glossary tab, active sort column highlighted, By Season/By Game/All-Time, Export); [NBA stats](https://www.nba.com/stats/players/traditional) (observed: Standard/Expanded toggle and a 20+ column table with horizontal scroll).
**What:** Group columns (Basic / Advanced / Goalie), a glossary popover for abbreviations, sticky header, active-sort highlight, CSV export.
**Why:** Floorball tables use ÖV/ÖF/MS and soon advanced metrics. A 20-column wall is the fastest way to make a stats page feel like work.
**Effort / surface:** Small–Medium. → `/statistik`, standings, team roster.

## If we do only five things

1. **Match page tabs with inline Table and H2H** — biggest gap, and Table/H2H can ship on existing data this month. Every result link becomes a destination, not a dead end.
2. **League hub restructure** — season selector, tab row, form-in-table, zone strips, rail. This is the browse backbone and the page search lands on.
3. **Peek cards for players and teams** — one component, reused across five surfaces. The most visible "better than stats.innebandy.se" moment on every table.
4. **Player page depth** — snapshot + rank badges + career table first; game log later. Without this, player links from search and leaders are thin.
5. **Command-palette search** — cheapest high-impact win; `cmdk` is installed and `/api/search` already groups by kind. Facets + crests + Ctrl K make it feel modern.

**Bonus, with #2:** ship the mobile bottom bar and table "See more" — small, and they make the rest legible on a phone.

## Anti-patterns to avoid

- **Ad/betting-heavy layouts.** Flashscore's match page (observed) puts six bookmaker rows and a ~300 px betting rail beside the preview; on mobile, odds sit above content. [stats.innebandy.se](https://stats.innebandy.se/) (observed) opens with a full-width VSM banner above the league tiles. Never inject betting; at most one house sponsor below content.
- **Hover-only information on touch.** NN/g: tooltips work only with mouse/keyboard and must not carry vital information (https://www.nngroup.com/articles/tooltip-guidelines/). Every peek needs click/tap, focus and Esc.
- **Nested dropdowns and multi-level menus.** Flashscore (observed) combines a country tree, league tree and "More"; Pratt's FotMob critique flags two competing menus (https://ixd.prattsi.org/2021/09/design-critique-fotmob-android-app/). Use one level of tabs and one overflow menu; put filters on the page they filter.
- **Twenty-column dumps.** NBA's stats table (observed) overflows the viewport with 20+ columns at 1440 px. Group columns, hide advanced ones by default, offer a glossary.
- **Tiny, silently truncated tab strips.** Flashscore mobile (observed) cuts "FIXTURES" at the right edge with no fade or affordance. Add scroll shadows or move overflow into "More".
- **Tabs and filters that lose state.** Encode season, tab and filter in the URL; Baymard documents how losing filter state on Back breaks the return trip (https://baymard.com/blog/ecommerce-filter-ui). FotMob puts match and league tabs in the URL; copy that.
- **Interstitials before content.** [stats.innebandy.se](https://stats.innebandy.se/) (observed) puts a Cloudflare human check over the page; [FUTBIN](https://www.futbin.com/) (observed) interrupts content with an ad-block modal. No wall between a fan and a score.
- **Banner heroes and duplicated navigation.** The incumbent's banner takes the top third of the page before "Utvalda serier"; Flashscore's country tree duplicates the page's league context. One navigation model, no banner above the fold.
