# Navigation UX research for OpenFloorball

Research against primary sources + live DOM inspection of ui.shadcn.com (2026-11-29).
"Observed" = live DOM Playwright session on ui.shadcn.com or the vendored component source.

## Findings

### 1. Sidebar IA: nav vs. filters/facets

- ui.shadcn.com docs sidebar (observed: `div[data-slot="sidebar"]`) contains **only true page
  links** in flat groups (Introduction, Components, AI Elements, Get Started…). No filter
  facets, no per-page presets in global nav.
- Best-in-class pattern: **global sidebar = sections/pages; filters live on the page they
  filter**, next to the results. Baymard: on listing pages a persistent filter rail next to
  results is standard — but it is scoped to that page, not global nav
  (https://baymard.com/blog/ecommerce-filter-ui).
- OpenFloorball's "Länder" group breaks this: Herrar/Damer/Alla under a country are preset
  filter links (`/serier?land=SE&kon=men`), duplicating the country/gender pills already on
  /serier. Two mental models in one sidebar.

### 2. Back/forward flow

- Users expect Back to return to the "previous perceived page"; big view changes should be
  separate history entries (https://baymard.com/research-articles/back-button-expectations).
- Filter state should **survive Back**, which requires filters reflected in URL query params
  (https://baymard.com/blog/ecommerce-filter-ui, "Persist filter state on Back").
- OpenFloorball: /serier country/gender/level params are in the URL and SSR'd — good. The
  text search filters client-side via `input#serie-search` and is **not** in the URL — Back,
  refresh and shared links lose it (src/pages/serier.astro inline script).
- Breadcrumbs: WAI APG requires `<nav>` landmark labelled "Breadcrumb", an ordered list, and
  `aria-current="page"` on the current item
  (https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/). NN/g: breadcrumbs reflect site
  hierarchy and orient users arriving deep via search (https://www.nngroup.com/articles/breadcrumbs/).
- OpenFloorball's `PageHeader` eyebrow is `<div>/<span>/<a>` — no nav landmark, no list,
  no aria-current.
- Sidebar expand state is **not** URL-synced anywhere good; ui.shadcn.com does not sync
  collapsible-group state to the URL either (observed: expanding a group leaves the URL
  unchanged; only the sidebar's open/collapsed state persists, via a cookie in the component
  source). AppShell's `defaultOpen` from location is consistent with SOTA.

### 3. shadcn Sidebar specifics

- Observed live: current page marked with `data-active="true"` on
  `a[data-slot="sidebar-menu-button"]`; **no `aria-current` anywhere** (query for
  `[aria-current]` returned empty). AppShell already mirrors this via `isActive`.
- Vendored `src/components/ui/sidebar.tsx` (same component the docs site uses): mobile is a
  `Sheet` (`SheetContent` import, line ~11-25), sidebar open state persists via
  `document.cookie = ${SIDEBAR_COOKIE_NAME}...` (line ~82), `toggleSidebar` switches
  desktop/mobile via `useIsMobile`. So the Sheet sidebar comes for free — no custom work.
- Gap: because the component signals location only visually (`data-active`), add
  `aria-current="page"` on active links ourselves for a11y.

### 4. Mobile navigation

- The shadcn Sidebar renders as an off-canvas Sheet on mobile by default (component source).
  Keep `SidebarTrigger` in the sticky header (AppShell already does).
- NN/g: hamburger menus are the least discoverable pattern; sites that hide nav under a menu
  must compensate with cross-section links (https://www.nngroup.com/articles/mobile-navigation-patterns/).
- NN/g breadcrumb guideline: on mobile avoid tiny or wrapping breadcrumbs. Keep the eyebrow to
  2 crumbs (parent + current), truncate the middle on small screens.
- Baymard's Walmart case: relying on browser/edge-swipe Back as the only way up a hierarchy
  disorients users — in-page "up" links are needed.

### 5. Wayfinding for league → team → player

- Breadcrumbs are the primary tool when users arrive deep via search (NN/g, above) — this
  site's /serie, /lag, /spelare pages are exactly that case.
- Add a parent link on detail pages ("back to {league}") so users don't depend on Back
  (Baymard back-button expectations, above).
- Docs-style **prev/next** pagers (ui.shadcn.com docs pages) map to prev/next round on series
  pages — inferred mapping, not directly observed on a stats product.

## Recommendations (ranked)

1. **Move country presets out of the sidebar.** Problem: sidebar mixes pages and filter
   presets; "Länder" duplicates /serier pills and bloats the mobile sheet. Pattern: sidebar
   keeps only true pages (Start, Live, Alla serier, Om); country/gender selection lives solely
   in the /serier toolbar. Effort: small. Files: `src/components/app-shell.tsx` (drop
   countries handling), wherever nav is built (layout passing `nav`).
2. **Make the /serier text filter a URL param** (`?q=`, SSR-filtered like the other params).
   Problem: Back/refresh/share lose the text query, inconsistent with land/kon/niva. Effort:
   small. Files: `src/pages/serier.astro` (replace inline client script; keep a small
   script to sync input <-> param on load).
3. **Real breadcrumb semantics.** Problem: eyebrow is a div of spans; screen readers get no
   landmark or current-page marker. Pattern: WAI APG breadcrumb — `<nav aria-label="Brödsmulor">   <ol>`, `aria-current="page"` on the last crumb; hide separators with CSS. Effort: small.
   Files: `src/components/page-header.tsx`.
4. **`aria-current="page"` on active sidebar links.** Problem: `data-active` is visual-only
   (observed on ui.shadcn.com and in vendored component — no aria-current). Effort: small.
   Files: `src/components/app-shell.tsx` (pass aria-current on the `<a>` when isActive).
5. **"Tillbaka till {parent}" links on detail pages.** Problem: users rely on browser Back to
   escape team/series pages; direct/arrival deep links strand them. Pattern: prominent parent
   link at top (team → its series, series → Alla serier). Effort: small. Files:
   `src/pages/lag/[competition]/[team].astro`, `src/pages/serie/[id].astro`,
   `src/pages/spelare/[id].astro` (+ `page-header.tsx` slot if needed).
6. **Compact mobile breadcrumbs.** Problem: eyebrow with 3+ crumbs wraps/tinies on small
   screens (NN/g). Pattern: show parent + current only, truncate. Effort: small. Files:
   `src/components/page-header.tsx`.
7. **Prev/next round navigation on series pages** (docs-pager pattern). Problem: no lateral
   movement between rounds/fixtures. Effort: medium — needs match/round data in queries.
   Files: `src/pages/serie/[id].astro`, `src/lib/db/queries`.

Inferred vs observed: shadcn mobile-Sheet and cookie persistence, ui.shadcn.com active-link
markup, flat non-filter sidebar are observed. Items 6-7's product fit and the "sidebar keeps
only pages" norm beyond shadcn are inferred from the cited UX sources.
