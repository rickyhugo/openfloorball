import { load } from "cheerio"
import { and, eq, gte, lte } from "drizzle-orm"
import { getDb } from "../src/lib/db/client"
import { competition, game, season } from "../src/lib/db/schema"
import { ibisGet } from "../src/lib/ibis-live"

// Bounded result refresh. The site loads full seasons with the ingestion
// workers, but results arrive after a game ends. This job re-reads only the
// games around now and writes the few fields that change: status, score and
// how the game was decided.

const db = getDb()

const DAY_MS = 24 * 60 * 60_000
const HOUR_MS = 60 * 60_000
// A manual backfill can widen the window. The scheduled job keeps the
// default of three days so it stays a bounded refresh.
const LOOKBACK_DAYS = Number(process.env.REFRESH_LOOKBACK_DAYS ?? "3")
const WINDOW_FROM = new Date(Date.now() - LOOKBACK_DAYS * DAY_MS)
const WINDOW_TO = new Date(Date.now() + 6 * HOUR_MS)

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"

type GameStatus =
  "scheduled" | "live" | "finished" | "postponed" | "cancelled" | "awarded"
type DecidedBy = "regulation" | "overtime" | "shootout"

type WindowRow = {
  id: string
  source: string
  externalId: string
  status: GameStatus
  homeScore: number | null
  awayScore: number | null
  decidedBy: DecidedBy | null
  competitionExternalId: string
}

type Candidate = {
  row: WindowRow
  status: GameStatus
  homeScore: number | null
  awayScore: number | null
  // undefined means "leave decided_by alone".
  decidedBy?: DecidedBy | null
}

type Stats = {
  considered: number
  updated: number
  unchanged: number
  failed: number
}

function emptyStats(considered: number): Stats {
  return { considered, updated: 0, unchanged: 0, failed: 0 }
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size))
  }
  return out
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const value = key(item)
    const group = groups.get(value)
    if (group) group.push(item)
    else groups.set(value, [item])
  }
  return groups
}

function terminal(status: GameStatus) {
  return status === "finished" || status === "cancelled" || status === "awarded"
}

function toScore(value: string | number | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (value === null || value === undefined) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

// A flaky feed must not move a final result back to scheduled or live, and
// must not clear the score that is already stored.
function reconcile(row: WindowRow, candidate: Candidate) {
  const regressed = terminal(row.status) && !terminal(candidate.status)
  const status = regressed ? row.status : candidate.status
  let homeScore = candidate.homeScore
  let awayScore = candidate.awayScore
  if (status === "scheduled") {
    homeScore = null
    awayScore = null
  } else if (regressed) {
    homeScore = row.homeScore
    awayScore = row.awayScore
  } else {
    if (homeScore === null && row.homeScore !== null) homeScore = row.homeScore
    if (awayScore === null && row.awayScore !== null) awayScore = row.awayScore
  }
  const decidedBy = regressed ? undefined : candidate.decidedBy
  return { status, homeScore, awayScore, decidedBy }
}

async function writeCandidate(candidate: Candidate): Promise<boolean> {
  const row = candidate.row
  const next = reconcile(row, candidate)
  const decidedBy =
    next.decidedBy === undefined ? row.decidedBy : next.decidedBy
  if (
    next.status === row.status &&
    next.homeScore === row.homeScore &&
    next.awayScore === row.awayScore &&
    decidedBy === row.decidedBy
  ) {
    return false
  }

  await db
    .update(game)
    .set({
      status: next.status,
      homeScore: next.homeScore,
      awayScore: next.awayScore,
      ...(next.decidedBy === undefined ? {} : { decidedBy: next.decidedBy }),
      fetchedAt: new Date(),
    })
    .where(
      and(eq(game.source, row.source), eq(game.externalId, row.externalId))
    )
  return true
}

async function applyCandidates(candidates: Candidate[], stats: Stats) {
  for (const batch of chunk(candidates, 20)) {
    const results = await Promise.allSettled(batch.map(writeCandidate))
    for (const result of results) {
      if (result.status === "fulfilled") {
        if (result.value) stats.updated += 1
        else stats.unchanged += 1
      } else {
        stats.failed += 1
        console.error(`update failed: ${message(result.reason)}`)
      }
    }
  }
}

type IbisMatch = {
  MatchID: number
  MatchStatus: number
  HasFinalResult: boolean
  Cancelled: boolean
  Postponed: boolean
  Abandoned: boolean
  GoalsHomeTeam: number | null
  GoalsAwayTeam: number | null
  MatchResultTypeID: number | null
}

function ibisStatus(match: IbisMatch): GameStatus {
  if (match.Cancelled) return "cancelled"
  if (match.Postponed) return "postponed"
  if (match.Abandoned) return "awarded"
  if (match.HasFinalResult || match.MatchStatus === 4) return "finished"
  if (
    match.MatchStatus === 2 ||
    match.MatchStatus === 3 ||
    match.GoalsHomeTeam !== null
  ) {
    return "live"
  }
  return "scheduled"
}

function ibisDecidedBy(match: IbisMatch): DecidedBy | null {
  if (match.MatchResultTypeID === 1) return "regulation"
  if (match.MatchResultTypeID === 4) return "overtime"
  if (match.MatchResultTypeID === 5) return "shootout"
  return null
}

function ibisCandidate(row: WindowRow, match: IbisMatch): Candidate {
  const status = ibisStatus(match)
  return {
    row,
    status,
    homeScore: status === "scheduled" ? null : match.GoalsHomeTeam,
    awayScore: status === "scheduled" ? null : match.GoalsAwayTeam,
    decidedBy: status === "scheduled" ? null : ibisDecidedBy(match),
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// iBIS answers 429 when the refresh asks for many competitions too quickly.
// Retry the few rate-limited pages with a real backoff.
async function fetchIbisMatches(competitionId: string, attempt = 0) {
  try {
    return await ibisGet<IbisMatch[]>(
      `/v2/api/public/competitions/${competitionId}/matches`
    )
  } catch (error) {
    if (!/\b429\b/.test(message(error)) || attempt >= 3) throw error
    await sleep(5_000 * (attempt + 1))
    return fetchIbisMatches(competitionId, attempt + 1)
  }
}

async function refreshIbis(rows: WindowRow[], stats: Stats) {
  const competitions = [...groupBy(rows, (row) => row.competitionExternalId)]
  const candidates: Candidate[] = []
  for (const [competitionId, games] of competitions) {
    try {
      const matches = await fetchIbisMatches(competitionId)
      const byId = new Map(
        matches.map((match) => [String(match.MatchID), match])
      )
      for (const row of games) {
        const match = byId.get(row.externalId)
        if (match) candidates.push(ibisCandidate(row, match))
      }
    } catch (error) {
      stats.failed += games.length
      console.error(
        `[ibis] competition ${competitionId} failed: ${message(error)}`
      )
    }
    await sleep(250)
  }
  await applyCandidates(candidates, stats)
}

type FliigaLive = {
  status: string
  home_goals: number | string
  away_goals: number | string
}

function fliigaStatus(value: string): GameStatus {
  const status = value.toLowerCase()
  if (status === "live" || status === "break" || status === "penalties") {
    return "live"
  }
  if (status === "played") return "finished"
  if (status === "cancelled" || status === "canceled") return "cancelled"
  if (status === "postponed") return "postponed"
  return "scheduled"
}

async function fetchFliigaLive(id: string): Promise<FliigaLive | null> {
  if (!/^\d+$/.test(id)) return null
  const url = `https://fliiga.com/wp-admin/admin-ajax.php?action=match_live_data&match_id=${id}`
  let text = ""
  if (process.env.FLIIGA_COOKIE) {
    try {
      const response = await fetch(url, {
        headers: {
          "user-agent": USER_AGENT,
          accept: "application/json, text/plain, */*",
          referer: "https://fliiga.com/en/matches/men/",
          cookie: process.env.FLIIGA_COOKIE,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      })
      if (response.ok) text = await response.text()
    } catch {
      text = ""
    }
  }
  if (!text || text.trimStart().startsWith("<")) {
    const headers: Record<string, string> = {
      "user-agent": USER_AGENT,
      "x-return-format": "text",
      "x-no-cache": "true",
    }
    if (process.env.JINA_API_KEY) {
      headers.authorization = `Bearer ${process.env.JINA_API_KEY}`
    }
    const response = await fetch("https://r.jina.ai/" + url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) {
      throw new Error(`reader ${response.status}`)
    }
    text = await response.text()
  }
  const json = text.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return null
  return JSON.parse(json) as FliigaLive
}

function fliigaCandidate(row: WindowRow, data: FliigaLive): Candidate {
  const status = fliigaStatus(data.status)
  return {
    row,
    status,
    homeScore: status === "scheduled" ? null : toScore(data.home_goals),
    awayScore: status === "scheduled" ? null : toScore(data.away_goals),
  }
}

async function refreshFliiga(rows: WindowRow[], stats: Stats) {
  const candidates: Candidate[] = []
  for (const batch of chunk(rows, 2)) {
    const results = await Promise.allSettled(
      batch.map(async (row) => {
        const data = await fetchFliigaLive(row.externalId)
        if (!data) throw new Error("no live data")
        return fliigaCandidate(row, data)
      })
    )
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        candidates.push(result.value)
        return
      }
      stats.failed += 1
      console.error(
        `[fliiga] ${batch[index].externalId} failed: ${message(result.reason)}`
      )
    })
  }
  await applyCandidates(candidates, stats)
}

type SwissGame = {
  GameID: number
  GameStatusID: number
  HomeTeamScore: string
  AwayTeamScore: string
  Cancelled: boolean
  Interrupted: boolean
  HideResult: boolean
}

function swissStatus(game: SwissGame): GameStatus {
  if (game.Cancelled || game.Interrupted) return "cancelled"
  if (game.GameStatusID === 2) return "live"
  if (game.GameStatusID === 3 || game.GameStatusID === 4) return "finished"
  return "scheduled"
}

function swissCandidate(row: WindowRow, game: SwissGame): Candidate {
  const status = swissStatus(game)
  const hidden = status === "scheduled" || game.HideResult
  return {
    row,
    status,
    homeScore: hidden ? null : toScore(game.HomeTeamScore),
    awayScore: hidden ? null : toScore(game.AwayTeamScore),
  }
}

const SWISS_LEAGUES: Record<string, number> = {
  "swiss-lupl-men": 9380,
  "swiss-lupl-women": 9534,
}

async function fetchSwissLeague(leagueId: number): Promise<SwissGame[]> {
  const response = await fetch(
    `https://swissunihockey-api.azurewebsites.net/api/leagueapi/getleaguegames?LeagueID=${leagueId}`,
    {
      headers: {
        "user-agent": USER_AGENT,
        referer: "https://myapp.swissunihockey.ch/",
        origin: "https://myapp.swissunihockey.ch",
        accept: "application/json, text/plain, */*",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    }
  )
  if (!response.ok) {
    throw new Error(`league ${leagueId} -> ${response.status}`)
  }
  const body = (await response.json()) as SwissGame[]
  if (!Array.isArray(body)) {
    throw new Error(`league ${leagueId} returned no list`)
  }
  return body
}

async function refreshSwiss(rows: WindowRow[], stats: Stats) {
  const groups = [...groupBy(rows, (row) => row.competitionExternalId)]
  const results = await Promise.allSettled(
    Object.values(SWISS_LEAGUES).map(async (leagueId) => ({
      leagueId,
      games: await fetchSwissLeague(leagueId),
    }))
  )
  const byLeague = new Map<number, Map<string, SwissGame>>()
  for (const result of results) {
    if (result.status === "fulfilled") {
      byLeague.set(
        result.value.leagueId,
        new Map(result.value.games.map((game) => [String(game.GameID), game]))
      )
    } else {
      console.error(`[ch] league request failed: ${message(result.reason)}`)
    }
  }

  const candidates: Candidate[] = []
  for (const [competitionId, games] of groups) {
    const leagueId = SWISS_LEAGUES[competitionId]
    const byId = leagueId ? byLeague.get(leagueId) : undefined
    if (!byId) {
      stats.failed += games.length
      continue
    }
    for (const row of games) {
      const entry = byId.get(row.externalId)
      if (entry) candidates.push(swissCandidate(row, entry))
    }
  }
  await applyCandidates(candidates, stats)
}

type FcGame = {
  status: GameStatus
  homeScore: number | null
  awayScore: number | null
  decidedBy: DecidedBy | null
}

function parseFcGames(html: string): Map<string, FcGame> {
  const $ = load(html)
  const games = new Map<string, FcGame>()
  $("#games a.fs-match").each((_, element) => {
    const anchor = $(element)
    const id = anchor
      .attr("href")
      ?.split("/")
      .pop()
      ?.match(/^(\d+)-/)?.[1]
    if (!id) return
    const statusText = anchor.find(".fs-status").first().text().trim()
    const finished = /Final/.test(statusText)
    const status: GameStatus = finished
      ? "finished"
      : /cancel/i.test(statusText)
        ? "cancelled"
        : /postpon/i.test(statusText)
          ? "postponed"
          : "scheduled"
    const scores = anchor
      .find(".fs-match__scores span")
      .toArray()
      .map((score) => $(score).text().trim())
    games.set(id, {
      status,
      homeScore: finished ? toScore(scores[0]) : null,
      awayScore: finished ? toScore(scores[1]) : null,
      decidedBy: finished
        ? /PS/.test(statusText)
          ? "shootout"
          : /OT/.test(statusText)
            ? "overtime"
            : "regulation"
        : null,
    })
  })
  return games
}

async function fetchFcCategory(externalId: string) {
  const response = await fetch(
    `https://stats.floorballconnect.com/category/${externalId}.html`,
    {
      headers: { "user-agent": USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }
  )
  if (!response.ok) {
    throw new Error(`category ${externalId} -> ${response.status}`)
  }
  const games = parseFcGames(await response.text())
  if (games.size === 0) {
    throw new Error(`category ${externalId} parsed no games`)
  }
  return games
}

async function refreshFc(rows: WindowRow[], stats: Stats) {
  const categories = [...groupBy(rows, (row) => row.competitionExternalId)]
  const candidates: Candidate[] = []
  for (const batch of chunk(categories, 3)) {
    const results = await Promise.allSettled(
      batch.map(async ([category, games]) => {
        const parsed = await fetchFcCategory(category)
        const out: Candidate[] = []
        for (const row of games) {
          const entry = parsed.get(row.externalId)
          if (!entry) continue
          out.push({ row, ...entry })
        }
        return out
      })
    )
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        candidates.push(...result.value)
        return
      }
      const [, games] = batch[index]
      stats.failed += games.length
      console.error(`[fc] ${batch[index][0]} failed: ${message(result.reason)}`)
    })
  }
  await applyCandidates(candidates, stats)
}

async function runSource(
  label: string,
  rows: WindowRow[],
  run: (rows: WindowRow[], stats: Stats) => Promise<void>
) {
  const stats = emptyStats(rows.length)
  if (rows.length === 0) {
    console.log(`[${label}] no games in window`)
    return stats
  }
  try {
    await run(rows, stats)
  } catch (error) {
    stats.failed += Math.max(0, rows.length - stats.updated - stats.unchanged)
    console.error(`[${label}] refresh failed: ${message(error)}`)
  }
  console.log(
    `[${label}] ${stats.considered} games: ${stats.updated} updated, ${stats.unchanged} unchanged, ${stats.failed} failed`
  )
  return stats
}

const rows = await db
  .select({
    id: game.id,
    source: game.source,
    externalId: game.externalId,
    status: game.status,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    decidedBy: game.decidedBy,
    competitionExternalId: competition.externalId,
  })
  .from(game)
  .innerJoin(season, eq(season.id, game.seasonId))
  .innerJoin(competition, eq(competition.id, season.competitionId))
  .where(and(gte(game.startsAt, WINDOW_FROM), lte(game.startsAt, WINDOW_TO)))

const bySource = groupBy(rows, (row) => row.source)
console.log(
  `refresh window ${WINDOW_FROM.toISOString()} .. ${WINDOW_TO.toISOString()} (${rows.length} games)`
)

const total = emptyStats(rows.length)
const sources: Array<
  [string, (items: WindowRow[], stats: Stats) => Promise<void>]
> = [
  ["ibis", refreshIbis],
  ["fliiga", refreshFliiga],
  ["swissunihockey", refreshSwiss],
  ["fc", refreshFc],
]

for (const [source, run] of sources) {
  const stats = await runSource(source, bySource.get(source) ?? [], run)
  total.updated += stats.updated
  total.unchanged += stats.unchanged
  total.failed += stats.failed
}

for (const [source, sourceRows] of bySource) {
  if (!sources.some(([name]) => name === source)) {
    console.log(`[${source}] ${sourceRows.length} games: no refresh handler`)
  }
}

console.log(
  `refresh total: ${total.updated} updated, ${total.unchanged} unchanged, ${total.failed} failed`
)

if (total.updated === 0 && total.failed > 0) {
  process.exitCode = 1
}
