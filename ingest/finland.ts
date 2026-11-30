import { createHash } from "node:crypto"
import { load as loadHtml } from "cheerio"
import { and, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { getDb } from "../src/lib/db/client"
import { competition, game, season, teamSeason } from "../src/lib/db/schema"
import {
  loadExternalLeague,
  normalizeName,
  number,
  type ExternalGame,
  type ExternalGoalie,
  type ExternalPlayer,
  type ExternalStanding,
  type ExternalTeam,
} from "./external/load"

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"
const COOKIE = process.env.FLIIGA_COOKIE ?? ""
const FLIIGA = "https://fliiga.com"
const CURRENT_SEASON = "2026-2027"
const FLIIGA_SEASONS = [
  "2021-2022",
  "2022-2023",
  "2023-2024",
  "2024-2025",
  "2025-2026",
  CURRENT_SEASON,
]
// The federation's Torneopal instance keeps the second tier in these
// categories for every season (444 men, 401 women).
const DIVARI_SEASONS = ["2025-2026", CURRENT_SEASON]
const TORNEO_API = "https://salibandy-api.torneopal.net/taso/rest"
const TORNEO_KEY = "zsn3anknxzcfzc23k53jqdcd4pymutsf"

async function fetchHtml(url: string) {
  const headers: Record<string, string> = {
    "User-Agent": UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: `${FLIIGA}/`,
  }
  if (COOKIE) headers.Cookie = COOKIE
  const response = await fetch(url, { headers })
  if (!response.ok) throw new Error(`${url} -> ${response.status}`)
  const html = await response.text()
  if (html.includes("One moment, please")) {
    throw new Error(`${url} -> anti-bot interstitial`)
  }
  return html
}

async function fetchJson(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: `${FLIIGA}/`,
        ...(COOKIE ? { Cookie: COOKIE } : {}),
      },
    })
    if (response.ok) {
      const text = await response.text()
      try {
        return JSON.parse(text)
      } catch {
        // The anti-bot interstitial is HTML. Fall through to the reader.
      }
    }
  } catch {
    // Network failure. Fall through to the reader.
  }
  const response = await fetch("https://r.jina.ai/" + url, {
    headers: {
      "user-agent": UA,
      "x-return-format": "text",
      "x-no-cache": "true",
    },
  })
  if (!response.ok) throw new Error(`${url} -> ${response.status}`)
  return JSON.parse(await response.text())
}

type FinlandPlayer = {
  torneopal_id: string
  first_name: string
  last_name: string
  image_url: string | null
  games_played: number
  goals: number
  assists: number
  points: number
  penalty_minutes: number
  plus_minus: number
  shots: number
  blocks: number
  team_name: string
}

async function fetchScoreboard<T>(
  action: string,
  series: string,
  season: string
): Promise<T[]> {
  const url =
    `${FLIIGA}/wp-admin/admin-ajax.php` +
    `?action=${action}&season=${season}&phase=&series=${series}&lang=en`
  const data = await fetchJson(url)
  if (!Array.isArray(data)) {
    throw new Error(`${action} ${series} ${season} -> non-array response`)
  }
  return data as T[]
}

function optionalNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function int(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

async function fetchPlayers(
  gender: "men" | "women",
  teamsByName: Map<string, string>,
  season: string
): Promise<ExternalPlayer[]> {
  const series = gender === "men" ? "miehet" : "naiset"
  const rows = await fetchScoreboard<FinlandPlayer>(
    "fliiga_scoreboard_points",
    series,
    season
  )
  return rows.flatMap((row) => {
    const teamExternalId = teamsByName.get(normalizeName(row.team_name))
    if (!teamExternalId) return []
    return [
      {
        externalId: row.torneopal_id,
        name: `${row.first_name} ${row.last_name}`,
        teamExternalId,
        imageUrl: row.image_url,
        matches: row.games_played,
        goals: row.goals,
        assists: row.assists,
        points: row.points,
        penaltyMinutes: row.penalty_minutes,
        plusMinus: row.plus_minus,
        shots: row.shots,
        blocks: row.blocks,
      },
    ]
  })
}

type FinlandGoalie = {
  torneopal_id: string
  first_name: string
  last_name: string
  image_url: string | null
  games_played: number
  saves: number
  conceded: number
  shutouts: string | number
  save_percentage: string
  team_name: string
}

async function fetchGoalies(
  gender: "men" | "women",
  teamsByName: Map<string, string>,
  season: string
): Promise<ExternalGoalie[]> {
  const series = gender === "men" ? "miehet" : "naiset"
  const rows = await fetchScoreboard<FinlandGoalie>(
    "fliiga_scoreboard_goalkeepers",
    series,
    season
  )
  return rows.flatMap((row) => {
    const teamExternalId = teamsByName.get(normalizeName(row.team_name))
    if (!teamExternalId) return []
    const saves = optionalNumber(row.saves)
    const conceded = optionalNumber(row.conceded)
    return [
      {
        externalId: row.torneopal_id,
        name: `${row.first_name} ${row.last_name}`,
        teamExternalId,
        imageUrl: row.image_url,
        matches: row.games_played,
        shotsAgainst:
          saves !== null && conceded !== null ? saves + conceded : null,
        goalsAgainst: conceded,
        savePercentage: optionalNumber(row.save_percentage),
        cleanSheets: optionalNumber(row.shutouts) ?? 0,
      },
    ]
  })
}

function gameKey(home: string, away: string, startsAt: string | Date) {
  const iso = typeof startsAt === "string" ? startsAt : startsAt.toISOString()
  return `${normalizeName(home)}|${normalizeName(away)}|${iso.slice(0, 16)}`
}

async function existingGameIds(competitionExternalId: string, label: string) {
  const db = getDb()
  const home = alias(teamSeason, "home")
  const away = alias(teamSeason, "away")
  const rows = await db
    .select({
      externalId: game.externalId,
      startsAt: game.startsAt,
      home: home.name,
      away: away.name,
    })
    .from(game)
    .innerJoin(season, eq(season.id, game.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .innerJoin(home, eq(home.id, game.homeTeamSeasonId))
    .innerJoin(away, eq(away.id, game.awayTeamSeasonId))
    .where(
      and(
        eq(competition.source, "fliiga"),
        eq(competition.externalId, competitionExternalId),
        eq(season.label, label)
      )
    )
  const ids = new Map<string, string>()
  for (const row of rows) {
    if (!row.startsAt) continue
    const key = gameKey(row.home, row.away, row.startsAt)
    const existing = ids.get(key)
    if (
      !existing ||
      (/^\d+$/.test(row.externalId) && !/^\d+$/.test(existing))
    ) {
      ids.set(key, row.externalId)
    }
  }
  return ids
}

function parseSchedule(html: string, existingIds: Map<string, string>) {
  const $ = loadHtml(html)
  const teams = new Map<string, ExternalTeam>()
  const teamsByName = new Map<string, string>()
  const games: ExternalGame[] = []

  $(".match-card").each((_, element) => {
    const card = $(element)
    const homeId = card.attr("data-match-home-team")
    const awayId = card.attr("data-match-away-team")
    const names = card
      .find(".match-team .team-name")
      .map((_, node) => $(node).text().trim())
      .get()
    if (!homeId || !awayId || names.length < 2) return

    const homeName = names[0]
    const awayName = names[1]
    const played = card.hasClass("match-Played")
    const gameday = Number(
      card.attr("data-match-gameday") ?? card.attr("data-game-time") ?? 0
    )
    const startsAt = gameday
      ? new Date(gameday * 1000).toISOString()
      : new Date().toISOString()
    const href = card.find("a.match-link").attr("href") ?? ""
    const id =
      card.attr("data-match-id") ??
      existingIds.get(gameKey(homeName, awayName, startsAt)) ??
      href.match(/\/matches\/[^/]+\/([^/?#]+)/)?.[1]
    if (!id) return

    for (const [teamId, name] of [
      [homeId, homeName],
      [awayId, awayName],
    ] as const) {
      teams.set(teamId, { externalId: teamId, name })
      teamsByName.set(normalizeName(name), teamId)
    }

    const homeScore = played ? number(card.find(".home-goals").text()) : null
    const awayScore = played ? number(card.find(".away-goals").text()) : null

    games.push({
      externalId: id,
      startsAt,
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeScore,
      awayScore,
      status: played ? "finished" : "scheduled",
      decidedBy: played ? "regulation" : null,
    })
  })

  return { teams, teamsByName, games }
}

type FinlandStanding = {
  standing: number
  club_name: string
  games: number
  wins: number
  overtime_wins: number
  overtime_losses: number
  loses: number
  goals_for: number
  goals_against: number
  points: number
}

function parseStandings(
  rows: FinlandStanding[],
  teamsByName: Map<string, string>,
  teams: Map<string, ExternalTeam>
) {
  const standings: ExternalStanding[] = []
  for (const row of rows) {
    const position = int(row.standing)
    const teamName = (row.club_name ?? "").replace(/\s+/g, " ").trim()
    if (!position || !teamName) continue
    let teamId = teamsByName.get(normalizeName(teamName))
    if (!teamId) {
      teamId = `name-${normalizeName(teamName)}`
      teams.set(teamId, { externalId: teamId, name: teamName })
      teamsByName.set(normalizeName(teamName), teamId)
    }
    const played = int(row.games)
    const wins = int(row.wins)
    const overtimeWins = int(row.overtime_wins)
    const overtimeLosses = int(row.overtime_losses)
    const losses = int(row.loses)
    if (played && played !== wins + overtimeWins + overtimeLosses + losses) {
      console.warn(`${teamName}: played ${played} != results sum`)
    }
    standings.push({
      teamId,
      position,
      played,
      wins,
      overtimeWins,
      overtimeLosses,
      losses,
      goalsFor: int(row.goals_for),
      goalsAgainst: int(row.goals_against),
      points: int(row.points),
    })
  }
  return standings
}

type TorneopalTeam = {
  team_id: string
  team_name: string
  current_standing: number
  matches_played: string
  matches_won: string
  matches_tiedwon: string
  matches_tied: string
  matches_lost: string
  goals_for: string
  goals_against: string
  points: string
}

type TorneopalGroup = {
  group_id: string
  group_type: string
  teams: TorneopalTeam[]
}

type TorneopalMatch = {
  match_id: string
  group_id: string
  date: string
  time: string
  time_zone_offset: string
  status: string
  team_A_id: string
  team_A_name: string
  team_B_id: string
  team_B_name: string
  fs_A: string
  fs_B: string
  es_A: string
  es_B: string
  ps_A: string
  ps_B: string
  venue_name: string
}

type TorneopalPlayer = {
  player_id: string
  player_name: string
  first_name: string
  last_name: string
  team_id: string
  img_url: string
  matches_played: string
  goals: string
  assists: string
  points: string
  plus: string
  minus: string
  penaltyminutes: string
  shots: string
  blocks: string
  shots_saved: string
  goals_against: string
  save_percentage: string
}

type TorneopalCategory = {
  category_name: string
  season_id: string
  groups: TorneopalGroup[]
  player_statistics: TorneopalPlayer[]
  seasons: Array<{ season_id: string; competition_id: string }>
}

async function torneopal<T>(
  method: string,
  params: Record<string, string>
): Promise<T> {
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join("&")
  const signature = createHash("sha256")
    .update(`${method}?ysnyp4h6e9egetkc3s3v${query ? `&${query}` : ""}`)
    .digest("hex")
  const url = `${TORNEO_API}/${method}?${query ? `${query}&` : ""}hash=${signature}`
  const response = await fetch(url, {
    headers: {
      accept: `json/${TORNEO_KEY}`,
      origin: "https://tulospalvelu.salibandy.fi",
      referer: "https://tulospalvelu.salibandy.fi/",
      "user-agent": UA,
    },
  })
  if (!response.ok) throw new Error(`${method} -> ${response.status}`)
  return (await response.json()) as T
}

function decidedBy(match: TorneopalMatch) {
  if (match.ps_A !== "" || match.ps_B !== "") return "shootout" as const
  const extra = match.es_A !== "" || match.es_B !== ""
  if (extra && (match.es_A !== match.fs_A || match.es_B !== match.fs_B)) {
    return "overtime" as const
  }
  return "regulation" as const
}

type ApiSeason = {
  teams: Map<string, ExternalTeam>
  teamsByName: Map<string, string>
  teamIds: Map<string, string>
  games: ExternalGame[]
  standings: ExternalStanding[]
  category: TorneopalCategory
}

async function fetchApiSeason(
  competitionId: string,
  categoryId: string,
  mapTeamId: (teamId: string, name: string) => string
): Promise<ApiSeason> {
  const categoryResponse = await torneopal<{ category: TorneopalCategory }>(
    "getCategory",
    { competition_id: competitionId, category_id: categoryId }
  )
  const category = categoryResponse.category
  const group =
    category.groups.find((entry) => entry.group_type === "group_stage") ??
    category.groups[0]
  if (!group) throw new Error(`${categoryId}: no groups`)

  const teams = new Map<string, ExternalTeam>()
  const teamsByName = new Map<string, string>()
  const teamIds = new Map<string, string>()
  for (const team of group.teams) {
    const externalId = mapTeamId(team.team_id, team.team_name)
    teams.set(externalId, { externalId, name: team.team_name })
    teamsByName.set(normalizeName(team.team_name), externalId)
    teamIds.set(team.team_id, externalId)
  }

  const standings: ExternalStanding[] = []
  for (const team of group.teams) {
    const teamId = teamIds.get(team.team_id)
    const position = int(team.current_standing)
    if (!teamId || !position) continue
    standings.push({
      teamId,
      position,
      played: int(team.matches_played),
      wins: int(team.matches_won),
      overtimeWins: int(team.matches_tiedwon),
      overtimeLosses: int(team.matches_tied),
      losses: int(team.matches_lost),
      goalsFor: int(team.goals_for),
      goalsAgainst: int(team.goals_against),
      points: int(team.points),
    })
  }

  const matchesResponse = await torneopal<{ matches: TorneopalMatch[] }>(
    "getMatches",
    { competition_id: competitionId, category_id: categoryId }
  )
  const games: ExternalGame[] = []
  for (const match of matchesResponse.matches) {
    if (match.group_id !== group.group_id) continue
    const homeTeamId = teamIds.get(match.team_A_id)
    const awayTeamId = teamIds.get(match.team_B_id)
    if (!homeTeamId || !awayTeamId) continue
    const played = match.status === "Played"
    games.push({
      externalId: match.match_id,
      startsAt: new Date(
        `${match.date}T${match.time}${match.time_zone_offset}`
      ).toISOString(),
      homeTeamId,
      awayTeamId,
      homeScore: played ? int(match.fs_A) : null,
      awayScore: played ? int(match.fs_B) : null,
      status: played ? "finished" : "scheduled",
      decidedBy: played ? decidedBy(match) : null,
      venue: match.venue_name?.trim() || null,
    })
  }

  return { teams, teamsByName, teamIds, games, standings, category }
}

function parseTorneopalPlayers(
  rows: TorneopalPlayer[],
  teamIds: Map<string, string>
) {
  const players: ExternalPlayer[] = []
  const goalies: ExternalGoalie[] = []
  for (const row of rows) {
    const teamExternalId = teamIds.get(row.team_id)
    if (!teamExternalId) continue
    const name = `${row.first_name} ${row.last_name}`.trim()
    if (int(row.shots_saved) > 0) {
      const saves = optionalNumber(row.shots_saved)
      const conceded = optionalNumber(row.goals_against)
      goalies.push({
        externalId: row.player_id,
        name,
        teamExternalId,
        imageUrl: row.img_url || null,
        matches: int(row.matches_played),
        shotsAgainst:
          saves !== null && conceded !== null ? saves + conceded : null,
        goalsAgainst: conceded,
        savePercentage: optionalNumber(row.save_percentage),
        cleanSheets: null,
      })
      continue
    }
    players.push({
      externalId: row.player_id,
      name,
      teamExternalId,
      imageUrl: row.img_url || null,
      matches: int(row.matches_played),
      goals: int(row.goals),
      assists: int(row.assists),
      points: int(row.points),
      penaltyMinutes: int(row.penaltyminutes),
      plusMinus: int(row.plus) - int(row.minus),
      shots: optionalNumber(row.shots),
      blocks: optionalNumber(row.blocks),
    })
  }
  return { players, goalies }
}

function seasonLabel(season: string) {
  const [start, end] = season.split("-")
  return `${start}/${end.slice(2)}`
}

const FLIIGA_LEAGUES = [
  {
    gender: "men" as const,
    externalId: "fliiga-men",
    name: "F-Liiga Herrar",
    categoryId: "402",
  },
  {
    gender: "women" as const,
    externalId: "fliiga-women",
    name: "F-Liiga Damer",
    categoryId: "384",
  },
]

const DIVARI_LEAGUES = [
  {
    gender: "men" as const,
    externalId: "divari-men",
    name: "Divari Herrar",
    categoryId: "444",
  },
  {
    gender: "women" as const,
    externalId: "divari-women",
    name: "Divari Damer",
    categoryId: "401",
  },
]

for (const league of FLIIGA_LEAGUES) {
  const genderPath = league.gender === "men" ? "men" : "women"
  const current = parseSchedule(
    await fetchHtml(`${FLIIGA}/en/matches/${genderPath}/`),
    await existingGameIds(league.externalId, seasonLabel(CURRENT_SEASON))
  )
  const series = league.gender === "men" ? "miehet" : "naiset"

  for (const season of FLIIGA_SEASONS) {
    let teams: Map<string, ExternalTeam>
    let teamsByName: Map<string, string>
    let games: ExternalGame[]
    let standings: ExternalStanding[]

    if (season === CURRENT_SEASON) {
      teams = new Map(current.teams)
      teamsByName = new Map(current.teamsByName)
      games = current.games
      standings = parseStandings(
        await fetchScoreboard<FinlandStanding>(
          "fliiga_scoreboard_standings",
          series,
          season
        ),
        teamsByName,
        teams
      )
    } else {
      const data = await fetchApiSeason(
        `sb${season.slice(0, 4)}`,
        league.categoryId,
        (teamId, name) =>
          current.teamsByName.get(normalizeName(name)) ?? `tp-${teamId}`
      )
      teams = data.teams
      teamsByName = data.teamsByName
      games = data.games
      standings = data.standings
    }

    if (games.length === 0) {
      console.warn(`${league.name} ${seasonLabel(season)}: no games, skipped`)
      continue
    }

    const players = await fetchPlayers(
      league.gender,
      teamsByName,
      season
    ).catch((error) => {
      console.warn(
        `player stats ${league.gender} ${season} failed`,
        String(error)
      )
      return []
    })
    const goalies = await fetchGoalies(
      league.gender,
      teamsByName,
      season
    ).catch((error) => {
      console.warn(
        `goalie stats ${league.gender} ${season} failed`,
        String(error)
      )
      return []
    })
    const result = await loadExternalLeague({
      source: "fliiga",
      country: { id: "FI", name: "Finland" },
      competition: {
        externalId: league.externalId,
        name: league.name,
        categoryName: "F-Liiga",
        gender: league.gender,
      },
      seasonLabel: seasonLabel(season),
      teams: [...teams.values()],
      games,
      standings,
      players,
      goalies,
    })
    console.log(league.name, seasonLabel(season), {
      ...result,
      goalies: goalies.length,
    })
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

for (const league of DIVARI_LEAGUES) {
  for (const season of DIVARI_SEASONS) {
    try {
      const data = await fetchApiSeason(
        `sb${season.slice(0, 4)}`,
        league.categoryId,
        (teamId) => `tp-${teamId}`
      )
      if (data.category.season_id !== season) {
        console.warn(
          `${league.name}: ${season} resolved to ${data.category.season_id}`
        )
        continue
      }
      if (data.games.length === 0) {
        console.warn(`${league.name} ${seasonLabel(season)}: no games, skipped`)
        continue
      }
      const { players, goalies } = parseTorneopalPlayers(
        data.category.player_statistics,
        data.teamIds
      )
      const result = await loadExternalLeague({
        source: "fliiga",
        country: { id: "FI", name: "Finland" },
        competition: {
          externalId: league.externalId,
          name: league.name,
          categoryName: "Divari",
          gender: league.gender,
        },
        seasonLabel: seasonLabel(season),
        teams: [...data.teams.values()],
        games: data.games,
        standings: data.standings,
        players,
        goalies,
      })
      console.log(league.name, seasonLabel(season), {
        ...result,
        goalies: goalies.length,
      })
    } catch (error) {
      console.warn(
        `${league.name} ${seasonLabel(season)} failed`,
        String(error)
      )
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}
