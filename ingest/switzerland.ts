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
import { fcPenaltyMinutes, fetchFloorballConnectPims } from "./floorballconnect"

const API = "https://swissunihockey-api.azurewebsites.net/api"

const API_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
  referer: "https://myapp.swissunihockey.ch/",
  origin: "https://myapp.swissunihockey.ch",
  accept: "application/json",
}

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${API}/${path}`, { headers: API_HEADERS })
  if (!response.ok) throw new Error(`${path} -> ${response.status}`)
  return (await response.json()) as T
}

function teamName(value: string) {
  return value.replace(/\s*\([^)]*\)\s*$/, "").trim()
}

type SwissStatRow = {
  Position?: string
  ItemID: number
  Name: string
  Details: string
  ValueColumns: Array<{ Value: string }>
}

type SwissTable = {
  TableHeader: { ValueColumnLabels: Array<{ Label: string }> }
  Rows: SwissStatRow[]
}

type SwissGameRow = {
  GameID: number
  GameStatusID: number
  HomeTeamClubName: string
  AwayTeamClubName: string
  HomeTeamScore: string | null
  AwayTeamScore: string | null
  GameTime: string
  FinalResultTypeID: number
  ArenaName: string | null
  HideResult: boolean
}

// FinalResultTypeID on the league games endpoint: 0 regulation, 1 overtime,
// 2 penalty shootout. Verified against the fixtures page for 2025/26.
const DECIDED_BY = ["regulation", "overtime", "shootout"] as const

function readStandings(
  table: SwissTable,
  addTeam: (name: string) => string | null
): ExternalStanding[] {
  const columns = new Map(
    table.TableHeader.ValueColumnLabels.map((column, index) => [
      column.Label,
      index,
    ])
  )
  const cell = (row: SwissStatRow, label: string) => {
    const index = columns.get(label)
    return index === undefined ? "" : (row.ValueColumns[index]?.Value ?? "")
  }
  const standings: ExternalStanding[] = []
  for (const row of table.Rows) {
    const teamId = addTeam(row.Name)
    if (!teamId) continue
    const [goalsFor, goalsAgainst] = cell(row, "GF-GA").split("-").map(number)
    standings.push({
      teamId,
      position: number(row.Position ?? ""),
      played: number(cell(row, "GP")),
      wins: number(cell(row, "W")),
      overtimeWins: number(cell(row, "OTW")),
      overtimeLosses: number(cell(row, "OTL")),
      losses: number(cell(row, "L")),
      goalsFor,
      goalsAgainst,
      points: number(cell(row, "P")),
    })
  }
  return standings
}

function readGames(
  rows: SwissGameRow[],
  addTeam: (name: string) => string | null
): ExternalGame[] {
  const games: ExternalGame[] = []
  for (const row of rows) {
    const homeTeamId = addTeam(row.HomeTeamClubName)
    const awayTeamId = addTeam(row.AwayTeamClubName)
    if (!homeTeamId || !awayTeamId) continue
    const finished = row.GameStatusID === 3 && !row.HideResult
    const startsAt = new Date(row.GameTime).toISOString()
    games.push({
      externalId: String(row.GameID),
      startsAt,
      homeTeamId,
      awayTeamId,
      homeScore: finished ? number(row.HomeTeamScore ?? "0") : null,
      awayScore: finished ? number(row.AwayTeamScore ?? "0") : null,
      status: finished ? "finished" : "scheduled",
      decidedBy: finished
        ? (DECIDED_BY[row.FinalResultTypeID] ?? "regulation")
        : null,
      venue: row.ArenaName || null,
    })
  }
  return games
}

// LeagueIDs per season come from the league organizer API:
// /api/leagueorganizerapi/getleagueorganizerleaguecategories
//   ?LeagueOrganizerID=1&GenderID=1&SeasonID=<season>
// Each season gets fresh IDs, and 1. Liga splits into two groups.
type CompetitionConfig = {
  gender: "men" | "women"
  name: string
  externalId: string
  categoryName: string
  seasons: Record<string, number>
  fcCategories?: Record<string, string>
}

const COMPETITIONS: CompetitionConfig[] = [
  {
    gender: "men",
    name: "L-UPL Herrar",
    externalId: "swiss-lupl-men",
    categoryName: "Lidl Unihockey Prime League",
    seasons: {
      "2023/24": 7269,
      "2024/25": 7850,
      "2025/26": 8469,
      "2026/27": 9380,
    },
    fcCategories: {
      "2025/26": "ch-25-26-regular-season",
      "2026/27": "ch-26-27-regular-season",
    },
  },
  {
    gender: "women",
    name: "L-UPL Damer",
    externalId: "swiss-lupl-women",
    categoryName: "Lidl Unihockey Prime League",
    seasons: {
      "2023/24": 7264,
      "2024/25": 7789,
      "2025/26": 8523,
      "2026/27": 9534,
    },
    fcCategories: {
      "2026/27": "chw-26-27-regular-season",
    },
  },
  {
    gender: "men",
    name: "1. Liga GF Herrar Grupp 1",
    externalId: "swiss-1liga-gf-men-1",
    categoryName: "1. Liga GF",
    seasons: {
      "2023/24": 7221,
      "2024/25": 7753,
      "2025/26": 8677,
      "2026/27": 9387,
    },
  },
  {
    gender: "men",
    name: "1. Liga GF Herrar Grupp 2",
    externalId: "swiss-1liga-gf-men-2",
    categoryName: "1. Liga GF",
    seasons: {
      "2023/24": 7281,
      "2024/25": 7754,
      "2025/26": 8678,
      "2026/27": 9386,
    },
  },
  {
    gender: "women",
    name: "1. Liga GF Damer Grupp 1",
    externalId: "swiss-1liga-gf-women-1",
    categoryName: "1. Liga GF",
    seasons: {
      "2023/24": 7265,
      "2024/25": 7765,
      "2025/26": 8562,
      "2026/27": 9427,
    },
  },
  {
    gender: "women",
    name: "1. Liga GF Damer Grupp 2",
    externalId: "swiss-1liga-gf-women-2",
    categoryName: "1. Liga GF",
    seasons: {
      "2023/24": 7279,
      "2024/25": 7799,
      "2025/26": 8563,
      "2026/27": 9428,
    },
  },
]

type League = {
  id: number
  gender: "men" | "women"
  name: string
  externalId: string
  categoryName: string
  seasonLabel: string
  fcCategory?: string
}

const leagues: League[] = COMPETITIONS.flatMap((competition) =>
  Object.entries(competition.seasons).map(([seasonLabel, id]) => ({
    id,
    gender: competition.gender,
    name: competition.name,
    externalId: competition.externalId,
    categoryName: competition.categoryName,
    seasonLabel,
    fcCategory: competition.fcCategories?.[seasonLabel],
  }))
)

async function fetchGoalies(
  leagueId: number,
  teamsByName: Map<string, string>
): Promise<ExternalGoalie[]> {
  const table = await api<{ Rows: SwissStatRow[] }>(
    `statisticstableapi/initgoalkeepercleansheetstatisticsforleague?LeagueID=${leagueId}`
  )
  let unknownTeams = 0
  const goalies = table.Rows.flatMap((row) => {
    const teamExternalId = teamsByName.get(normalizeName(row.Details))
    if (!teamExternalId) {
      unknownTeams++
      return []
    }
    return [
      {
        externalId: String(row.ItemID),
        name: row.Name,
        teamExternalId,
        imageUrl: null,
        matches: number(row.ValueColumns[0]?.Value ?? "0"),
        shotsAgainst: null,
        goalsAgainst: null,
        savePercentage: null,
        cleanSheets: number(row.ValueColumns[1]?.Value ?? "0"),
      },
    ]
  })
  if (unknownTeams) {
    console.warn(
      `goalie stats ${leagueId}: ${unknownTeams} rows without a known team`
    )
  }
  return goalies
}

async function fetchPlayers(
  leagueId: number,
  fcCategory: string | undefined,
  teamsByName: Map<string, string>
): Promise<ExternalPlayer[]> {
  const rows = await api<SwissStatRow[]>(
    `statisticstableapi/getplayerstatisticsforleague?LeagueID=${leagueId}&PageID=0&PageSize=1000&SelectedColumnType=11`
  )
  // FloorballConnect only covers some top-league seasons. Without a
  // category, myapp's (zero) penalty minutes stay as published.
  const pims = fcCategory
    ? await fetchFloorballConnectPims(
        fcCategory,
        API_HEADERS["user-agent"],
        normalizeName
      )
    : new Map()
  let matched = 0
  const players = rows.flatMap((row) => {
    const teamExternalId = teamsByName.get(normalizeName(row.Details))
    if (!teamExternalId || row.ValueColumns.length < 4) return []
    const pim = fcPenaltyMinutes(pims, row.Name, row.Details, normalizeName)
    if (pim !== null) matched++
    return [
      {
        externalId: String(row.ItemID),
        name: row.Name,
        teamExternalId,
        imageUrl: null,
        matches: number(row.ValueColumns[0].Value),
        goals: number(row.ValueColumns[1].Value),
        assists: number(row.ValueColumns[2].Value),
        points: number(row.ValueColumns[3].Value),
        penaltyMinutes: pim ?? number(row.ValueColumns[4]?.Value ?? "0"),
      },
    ]
  })
  console.log(
    fcCategory
      ? `PIM ${fcCategory}: ${matched}/${rows.length} myapp rows matched from ${pims.size} FloorballConnect names`
      : `PIM league ${leagueId}: no FloorballConnect category, using myapp values`
  )
  return players
}

const failures: string[] = []
const summary: string[] = []

for (const league of leagues) {
  try {
    const teamMap = new Map<string, ExternalTeam>()
    const teamsByName = new Map<string, string>()
    const addTeam = (rawName: string) => {
      const name = teamName(rawName)
      if (!name) return null
      const key = normalizeName(name)
      const existing = teamsByName.get(key)
      if (existing) return existing
      const externalId = `ch-${key}`
      teamMap.set(externalId, { externalId, name })
      teamsByName.set(key, externalId)
      return externalId
    }

    const table = await api<SwissTable>(
      `statisticstableapi/initleaguetable?LeagueID=${league.id}`
    )
    const standings = readStandings(table, addTeam)
    // getleaguegames is scoped to the exact LeagueID. The fixtures page and
    // getpreviousleaguegames return the whole league category, so they also
    // include playoff and playout games and would pollute the regular season.
    const gameRows = await api<SwissGameRow[]>(
      `leagueapi/getleaguegames?LeagueID=${league.id}`
    )
    const games = readGames(gameRows, addTeam)

    const players = await fetchPlayers(
      league.id,
      league.fcCategory,
      teamsByName
    ).catch((error) => {
      console.warn(`player stats ${league.id} failed`, String(error))
      return []
    })
    const goalies = await fetchGoalies(league.id, teamsByName).catch(
      (error) => {
        console.warn(`goalie stats ${league.id} failed`, String(error))
        return []
      }
    )

    await loadExternalLeague({
      source: "swissunihockey",
      country: { id: "CH", name: "Schweiz" },
      competition: {
        externalId: league.externalId,
        name: league.name,
        categoryName: league.categoryName,
        gender: league.gender,
      },
      seasonLabel: league.seasonLabel,
      teams: [...teamMap.values()],
      games,
      standings,
      players,
      goalies,
    })
    const line = `${league.name} ${league.seasonLabel}: ${teamMap.size} teams, ${games.length} games, ${players.length} players, ${goalies.length} goalies`
    console.log(line)
    summary.push(line)
  } catch (error) {
    const line = `${league.name} ${league.seasonLabel} (${league.id}) failed: ${String(error)}`
    console.error(line)
    failures.push(line)
  }
  await new Promise((resolve) => setTimeout(resolve, 500))
}

console.log("\nSummary")
for (const line of summary) console.log(`  ${line}`)
if (failures.length) {
  console.error(`\n${failures.length} league-season(s) failed`)
  for (const line of failures) console.error(`  ${line}`)
  process.exitCode = 1
}
