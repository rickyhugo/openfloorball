import { pathToFileURL } from "node:url"
import { load } from "cheerio"
import {
  loadExternalLeague,
  MONTHS,
  normalizeSpacedName,
  number,
  type ExternalGame,
  type ExternalPlayer,
  type ExternalStanding,
  type ExternalTeam,
} from "./external/load"

// FloorballConnect (stats.floorballconnect.com) covers Czechia, Slovakia,
// Latvia and Germany as static category pages. One page per league-season
// carries the standings table and every game; a sibling -players.html page
// carries the player table (G/A/P/PIM).

const FBC = "https://stats.floorballconnect.com"
const TIME_ZONE = "Europe/Stockholm"

type Season = {
  ss: string
  label: string
  // First calendar year of the season (Jul-Dec).
  startYear: number
  // Category prefixes with a regular-season page for this season.
  categories: string[]
}

// FloorballConnect also archives 2022/23-2024/25 for Germany, but those are
// season-summary pages without game or player tables. The current format
// starts at 2025/26; CZ/SK/LV have nothing earlier.
const SEASONS: Season[] = [
  {
    ss: "25-26",
    label: "2025/26",
    startYear: 2025,
    categories: ["cz", "sk", "lv", "de"],
  },
  {
    ss: "26-27",
    label: "2026/27",
    startYear: 2026,
    categories: ["cz", "czw", "sk", "skw", "lv", "lvw", "de", "dew"],
  },
]
const HEADERS = {
  "user-agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
}

type Category = {
  // Category prefix on FloorballConnect. Germany's men league has no
  // prefix at all ("/category/26-27-regular-season.html").
  cc: string
  country: { id: string; name: string }
  name: string
  gender: "men" | "women"
}

const CATEGORIES: Category[] = [
  {
    cc: "cz",
    country: { id: "CZ", name: "Tjeckien" },
    name: "ČEZ Extraliga",
    gender: "men",
  },
  {
    cc: "czw",
    country: { id: "CZ", name: "Tjeckien" },
    name: "ČEZ Extraliga žen",
    gender: "women",
  },
  {
    cc: "sk",
    country: { id: "SK", name: "Slovakien" },
    name: "Extraliga mužov",
    gender: "men",
  },
  {
    cc: "skw",
    country: { id: "SK", name: "Slovakien" },
    name: "Extraliga žien",
    gender: "women",
  },
  {
    cc: "lv",
    country: { id: "LV", name: "Lettland" },
    name: "ELVI līga",
    gender: "men",
  },
  {
    cc: "lvw",
    country: { id: "LV", name: "Lettland" },
    name: "ELVI līga sievietēm",
    gender: "women",
  },
  {
    cc: "de",
    country: { id: "DE", name: "Tyskland" },
    name: "1. FBL Herren",
    gender: "men",
  },
  {
    cc: "dew",
    country: { id: "DE", name: "Tyskland" },
    name: "1. FBL Damen",
    gender: "women",
  },
]

function categorySlug(cc: string, season: Season) {
  return `${cc === "de" ? "" : `${cc}-`}${season.ss}-regular-season`
}

function categoryUrl(cc: string, season: Season) {
  return `${FBC}/category/${categorySlug(cc, season)}.html`
}

function playersUrl(category: string) {
  return `${FBC}/category/${category}-players.html`
}

// Game dates render as "Sun 22 Nov" without a year. A European floorball
// season runs Jul-Dec (first year) and Jan-Jun (second year).
function fbcDateKey(value: string, startYear: number) {
  const match = value.match(/(\d{1,2})\s+([A-Z][a-z]{2})/)
  if (!match) return null
  const day = Number(match[1])
  const month = MONTHS[match[2]]
  if (month === undefined) return null
  const year = month >= 7 ? startYear : startYear + 1
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

function zonedToIso(dateKey: string, time: string) {
  const [year, month, day] = dateKey.split("-").map(Number)
  const [hour, minute] = time.split(":").map(Number)
  const asUtc = Date.UTC(year, month - 1, day, hour, minute)
  const offsetAt = (instant: number) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(instant))
    const get = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value)
    return (
      Date.UTC(
        get("year"),
        get("month") - 1,
        get("day"),
        get("hour"),
        get("minute")
      ) - instant
    )
  }
  const firstOffset = offsetAt(asUtc)
  const first = new Date(asUtc - firstOffset)
  const secondOffset = offsetAt(first.getTime())
  return (
    firstOffset === secondOffset ? first : new Date(asUtc - secondOffset)
  ).toISOString()
}

type FbcGameRow = {
  id: string
  dateKey: string
  time: string
  finished: boolean
  decidedBy: "regulation" | "overtime" | "shootout"
  homeId: string
  awayId: string
  homeScore: number | null
  awayScore: number | null
  venue: string | null
}

type FbcCategory = {
  teams: ExternalTeam[]
  // Normalized team name -> external id, shared by the standings, game
  // and player parsers (the player table only carries plain team names).
  teamIds: Map<string, string>
  standings: ExternalStanding[]
  games: FbcGameRow[]
}

// Crest logo files are per-team stable hashes, e.g.
// /theme/team-logos/cz-24fa1dcd90118d95.png.
function teamExternalId(crestHref: string | undefined, name: string) {
  const file = crestHref?.split("/").pop() ?? ""
  if (/^[a-z]{2,3}-[0-9a-f]+\.png$/.test(file)) return file.replace(".png", "")
  return normalizeSpacedName(name).replace(/\s+/g, "-")
}

type FcPlayerRow = { name: string; team: string; pim: number }

// Swiss myapp reports 0 penalty minutes for every player, so its ingest
// paths overlay the FloorballConnect player table instead.
export async function fetchFloorballConnectPims(
  category: string,
  userAgent: string,
  key: (value: string) => string
): Promise<Map<string, FcPlayerRow[]>> {
  try {
    const response = await fetch(playersUrl(category), {
      headers: { "user-agent": userAgent },
    })
    if (!response.ok)
      throw new Error(`floorballconnect ${category} -> ${response.status}`)
    const html = await response.text()
    const pims = new Map<string, FcPlayerRow[]>()
    for (const match of html.matchAll(
      /data-player-name="([^"]*)"\s*data-team-name="([^"]*)"([\s\S]*?)<\/tr>/g
    )) {
      const cells = [...match[3].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(
        (cell) => cell[1].replace(/<[^>]*>/g, "").trim()
      )
      const pim = Number(cells[cells.length - 1])
      if (!Number.isFinite(pim)) continue
      const nameKey = key(match[1])
      const row = { name: match[1], team: match[2], pim }
      const existing = pims.get(nameKey)
      if (existing) existing.push(row)
      else pims.set(nameKey, [row])
    }
    return pims
  } catch (error) {
    console.warn(`floorballconnect ${category} failed`, String(error))
    return new Map()
  }
}

// Match by name, using the team only to break ties when the same name
// appears on two teams.
export function fcPenaltyMinutes(
  pims: Map<string, FcPlayerRow[]>,
  name: string,
  team: string,
  key: (value: string) => string
): number | null {
  const candidates = pims.get(key(name))
  if (!candidates) return null
  const onTeam = candidates.filter((row) => key(row.team) === key(team))
  const usable = onTeam.length > 0 ? onTeam : candidates
  return usable.length === 1 ? usable[0].pim : null
}

async function fetchCategory(
  category: Category,
  season: Season
): Promise<FbcCategory> {
  const response = await fetch(categoryUrl(category.cc, season), {
    headers: HEADERS,
  })
  if (!response.ok) throw new Error(`category failed: ${response.status}`)
  const $ = load(await response.text())

  const teams: ExternalTeam[] = []
  const teamIds = new Map<string, string>()
  const registerTeam = (name: string, crestHref?: string) => {
    if (!name) return null
    const key = normalizeSpacedName(name)
    const existing = teamIds.get(key)
    if (existing) return existing
    const teamId = teamExternalId(crestHref, name)
    teamIds.set(key, teamId)
    teams.push({ externalId: teamId, name })
    return teamId
  }

  // Standings: read columns by header text, hidden rate columns would
  // otherwise shift every index.
  const table = $("table[data-standings]")
  const columns = new Map<string, number>()
  table.find("thead th").each((index, th) => {
    const text = $(th).text().trim()
    if (text) columns.set(text, index)
  })
  const cell = (texts: string[], label: string) => {
    const index = columns.get(label)
    return index === undefined ? "" : (texts[index] ?? "")
  }

  const standings: ExternalStanding[] = []
  table.find("tbody tr").each((_, row) => {
    const cells = $(row).find("td").toArray()
    if (cells.length === 0) return
    const texts = cells.map((c) => $(c).text().trim())
    const teamCell = $(cells[columns.get("Team") ?? 1])
    // Same extractor as the game rows: the crest initials span would
    // otherwise end up in the name.
    const name =
      teamCell
        .find(".fs-team span:not(.fs-match__place)")
        .last()
        .text()
        .trim() || texts[columns.get("Team") ?? 1]
    const teamId = registerTeam(
      name,
      teamCell.find("img.fs-crest__logo").attr("src")
    )
    if (!teamId) return
    const goals = cell(texts, "Goals").split(":")
    standings.push({
      teamId,
      position: number(cell(texts, "#")),
      played: number(cell(texts, "GP")),
      wins: number(cell(texts, "W")),
      overtimeWins: number(cell(texts, "OTW")),
      overtimeLosses: number(cell(texts, "OTL")),
      losses: number(cell(texts, "L")),
      goalsFor: number(goals[0] ?? ""),
      goalsAgainst: number(goals[1] ?? ""),
      points: number(cell(texts, "Pts")),
    })
  })

  const games: FbcGameRow[] = []
  const seen = new Set<string>()
  // The table-place span (#N) lives inside .fs-team for upcoming games.
  const nameOf = (team: ReturnType<typeof $>) =>
    team.find("span:not(.fs-match__place)").last().text().trim()
  $("#games a.fs-match").each((_, element) => {
    const anchor = $(element)
    const id = anchor
      .attr("href")
      ?.split("/")
      .pop()
      ?.match(/^(\d+)-/)?.[1]
    if (!id || seen.has(id)) return
    const matchTeams = anchor.find(".fs-match__teams .fs-team").toArray()
    if (matchTeams.length < 2) return
    const statusText = anchor.find(".fs-status").first().text().trim()
    const finished = /Final/.test(statusText)
    const time = statusText.match(/^(\d{1,2}:\d{2})$/)?.[1] ?? "00:00"
    const dateKey = fbcDateKey(
      anchor.find(".fs-match__meta span").first().text().trim(),
      season.startYear
    )
    if (!dateKey) return
    seen.add(id)
    const homeId = registerTeam(nameOf($(matchTeams[0])))
    const awayId = registerTeam(nameOf($(matchTeams[1])))
    if (!homeId || !awayId) return
    const scores = anchor
      .find(".fs-match__scores span")
      .toArray()
      .map((score) => $(score).text().trim())
    games.push({
      id,
      dateKey,
      time,
      finished,
      decidedBy: statusText.includes("PS")
        ? "shootout"
        : statusText.includes("OT")
          ? "overtime"
          : "regulation",
      homeId,
      awayId,
      homeScore: finished && scores[0] ? number(scores[0]) : null,
      awayScore: finished && scores[1] ? number(scores[1]) : null,
      venue: anchor.find(".fs-match__venue").first().text().trim() || null,
    })
  })

  return { teams, teamIds, standings, games }
}

async function fetchPlayers(
  category: Category,
  season: Season,
  teamIds: Map<string, string>
): Promise<ExternalPlayer[]> {
  const response = await fetch(playersUrl(categorySlug(category.cc, season)), {
    headers: HEADERS,
  })
  if (!response.ok) throw new Error(`players failed: ${response.status}`)
  const $ = load(await response.text())
  const players: ExternalPlayer[] = []
  $("tr.player-search-row").each((_, row) => {
    const cells = $(row).find("td").toArray()
    if (cells.length < 7) return
    const name = $(cells[1]).text().trim()
    const externalId = ($(cells[1]).find("a").attr("href") ?? "")
      .match(/player-[0-9a-f]+\.html/)?.[0]
      ?.replace(".html", "")
    const teamId = teamIds.get(normalizeSpacedName($(cells[2]).text().trim()))
    if (!name || !externalId || !teamId) return
    players.push({
      externalId,
      name,
      teamExternalId: teamId,
      matches: 0,
      goals: number($(cells[3]).text()),
      assists: number($(cells[4]).text()),
      points: number($(cells[5]).text()),
      penaltyMinutes: number($(cells[6]).text()),
    })
  })
  return players
}

type LoadedCounts = {
  competitions: number
  teams: number
  games: number
  players: number
}

async function loadCategory(
  category: Category,
  season: Season
): Promise<LoadedCounts | null> {
  let parsed: FbcCategory
  try {
    parsed = await fetchCategory(category, season)
  } catch (error) {
    console.error(
      `[fc] ${season.label} ${category.cc}: skipped (${String(error)})`
    )
    return null
  }
  if (parsed.standings.length === 0) {
    console.error(`[fc] ${season.label} ${category.cc}: skipped (no standings)`)
    return null
  }

  let players: ExternalPlayer[] = []
  try {
    players = await fetchPlayers(category, season, parsed.teamIds)
  } catch (error) {
    console.error(
      `[fc] ${season.label} ${category.cc}: no player stats (${String(error)})`
    )
  }

  const games: ExternalGame[] = parsed.games.map((match) => ({
    externalId: match.id,
    startsAt: zonedToIso(match.dateKey, match.time),
    homeTeamId: match.homeId,
    awayTeamId: match.awayId,
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    status: match.finished ? "finished" : "scheduled",
    decidedBy: match.finished ? match.decidedBy : null,
    venue: match.venue,
  }))

  const result = await loadExternalLeague({
    source: "fc",
    country: category.country,
    competition: {
      externalId: categorySlug(category.cc, season),
      name: category.name,
      gender: category.gender,
    },
    seasonLabel: season.label,
    teams: parsed.teams,
    standings: parsed.standings,
    games,
    players,
  })
  console.log(
    `[fc] ${season.label} ${category.cc}: ${result.teams} teams, ${result.standings} standings, ${result.games} games, ${result.players} players`
  )
  return {
    competitions: 1,
    teams: result.teams,
    games: result.games,
    players: result.players,
  }
}

// A dropped connection from the static site or Neon should not abort the
// whole run. Every write is an upsert, so reloading a category is safe.
async function loadWithRetry(category: Category, season: Season) {
  let lastError: unknown
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await loadCategory(category, season)
    } catch (error) {
      lastError = error
      console.warn(
        `[fc] ${season.label} ${category.cc}: retry ${attempt} (${String(error)})`
      )
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
    }
  }
  throw lastError
}

async function main() {
  let total: LoadedCounts = {
    competitions: 0,
    teams: 0,
    games: 0,
    players: 0,
  }
  for (const season of SEASONS) {
    const counts: LoadedCounts = {
      competitions: 0,
      teams: 0,
      games: 0,
      players: 0,
    }
    for (const cc of season.categories) {
      const category = CATEGORIES.find((entry) => entry.cc === cc)
      if (!category) throw new Error(`unknown category: ${cc}`)
      const loaded = await loadWithRetry(category, season)
      if (!loaded) continue
      counts.competitions += loaded.competitions
      counts.teams += loaded.teams
      counts.games += loaded.games
      counts.players += loaded.players
    }
    console.log(
      `[fc] ${season.label}: ${counts.competitions} competitions, ${counts.teams} teams, ${counts.games} games, ${counts.players} players`
    )
    total = {
      competitions: total.competitions + counts.competitions,
      teams: total.teams + counts.teams,
      games: total.games + counts.games,
      players: total.players + counts.players,
    }
  }
  console.log(
    `[fc] total: ${total.competitions} competitions, ${total.teams} teams, ${total.games} games, ${total.players} players`
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main()
