import { mkdir, readFile, stat, writeFile } from "node:fs/promises"
import { ibisGet } from "../src/lib/ibis-live"

const RAW_ROOT = "data/raw/ibis"
const DEFAULT_SEASONS = [
  "2009-10",
  "2010-11",
  "2011-12",
  "2012-13",
  "2013-14",
  "2014-15",
  "2015-16",
  "2016-17",
  "2017-18",
  "2018-19",
  "2019-20",
  "2020-21",
]
const CONCURRENCY = Math.max(1, Number(process.env.IBIS_API_CONCURRENCY ?? "4"))
const INTERVAL_MS = Math.max(
  0,
  Number(process.env.IBIS_API_INTERVAL_MS ?? "250")
)
const FORCE = process.env.IBIS_FORCE === "1"
const ENUMERATE_ONLY = process.env.IBIS_ENUMERATE_ONLY === "1"

const SENIOR =
  /(Herrar|\bHerr\b|Damer|\bDam\b|SSL|Allsvenskan|Division|Norrlandsserien|Klubbhuset|SSB-Ligan)/i
const YOUTH =
  /(\bU\d|\bP\d|\bF\d|Pojk|Flick|Junior|\bHJ\b|\bDJ\b|Veteran|Oldboy|Motion|\bMix\b|Para|Poolspel|Sammandrag|Pantamera|Nivå|Ljusröd|\bRöd\b|\bBlå\b|\bGrön\b|Skol|Distriktslag|Utveckling|Ungdom)/i
const NOT_LEAGUE = /(Cup|Träning|Invitational|Pre-Season|Mästerskap|\bDM\b)/i

type SeasonRow = {
  SeasonID: number
  Name: string
  IsCurrentSeason: boolean
}

type FederationRow = {
  FederationID: number
  Name: string
}

type CompetitionRow = {
  CompetitionID: number
  CategoryID: number
  CategoryName: string
  Name: string
  LogotypeUrl: string | null
  FederationID?: number
}

type SeasonCounts = {
  label: string
  seasonId: number
  senior: number
  skipped: number
  fetched: number
  failed: number
  missing: number
}

type FetchState = "skipped" | "fetched" | "missing"

const STAT_FILES = (competitionId: number) => {
  const prefix = `competitions_${competitionId}`
  return {
    metadata: `${prefix}.json`,
    playerstats: `${prefix}_playerstatistics.json`,
    goaliestats: `${prefix}_goaliestatistics.json`,
    matches: `${prefix}_matches.json`,
    teamstats: `${prefix}_teamstatistics.json`,
    scoringPairs: `${prefix}_scoringPairs.json`,
  }
}

const ARRAY_ENDPOINTS = [
  { key: "playerstats", endpoint: "playerstatistics" },
  { key: "goaliestats", endpoint: "goaliestatistics" },
  { key: "matches", endpoint: "matches" },
  { key: "teamstats", endpoint: "teamstatistics" },
  { key: "scoringPairs", endpoint: "scoringPairs" },
] as const

function seasonLabel(name: string) {
  return name.replace("/", "-")
}

function isSenior(row: CompetitionRow) {
  const name = `${row.CategoryName} ${row.Name}`
  return SENIOR.test(name) && !YOUTH.test(name) && !NOT_LEAGUE.test(name)
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function statusOf(error: unknown) {
  const match = /failed: (\d{3})/.exec(String(error))
  return match ? Number(match[1]) : null
}

// The API rate-limits bursts. Space requests across the pool instead of
// letting every worker fire at once.
let nextSlot = 0
async function throttle() {
  const now = Date.now()
  const wait = Math.max(0, nextSlot - now)
  nextSlot = Math.max(now, nextSlot) + INTERVAL_MS
  if (wait > 0) await sleep(wait)
}

async function request<T>(path: string): Promise<T | null> {
  for (let attempt = 1; ; attempt += 1) {
    await throttle()
    try {
      return await ibisGet<T>(path)
    } catch (error) {
      const status = statusOf(error)
      if (status === 404 || status === 403) return null
      if (attempt >= 6) throw error
      const delay =
        status === 429
          ? Math.min(1_500 * 2 ** (attempt - 1), 15_000)
          : 400 * attempt
      await sleep(delay)
    }
  }
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T
  } catch {
    return null
  }
}

async function exists(path: string) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function writeJson(path: string, value: unknown) {
  await writeFile(path, JSON.stringify(value))
}

async function pool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
) {
  let next = 0
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      for (;;) {
        const index = next
        next += 1
        if (index >= items.length) return
        await worker(items[index])
      }
    }
  )
  await Promise.all(runners)
}

async function missingFiles(competitionId: number, dir: string) {
  const files = STAT_FILES(competitionId)
  const missing: string[] = []
  for (const name of Object.values(files)) {
    if (!(await exists(`${dir}/${name}`))) missing.push(name)
  }
  return missing
}

async function fetchCompetition(
  row: CompetitionRow,
  raw: string,
  federations: FederationRow[]
): Promise<FetchState> {
  const id = row.CompetitionID
  const dir = `${raw}/${id}`
  const files = STAT_FILES(id)
  const missing = FORCE ? Object.values(files) : await missingFiles(id, dir)
  if (missing.length === 0) return "skipped"

  await mkdir(dir, { recursive: true })
  const present = (name: string) => !missing.includes(name)

  if (!present(files.metadata)) {
    const metadata = await request<unknown>(`/v2/api/public/competitions/${id}`)
    if (!metadata) return "missing"
    await writeJson(`${dir}/${files.metadata}`, metadata)
  }

  for (const entry of ARRAY_ENDPOINTS) {
    const fileName = files[entry.key]
    if (present(fileName)) continue
    const body = await request<unknown[]>(
      `/v2/api/public/competitions/${id}/${entry.endpoint}`
    )
    await writeJson(`${dir}/${fileName}`, body ?? [])
  }

  await writeJson(`${dir}/federations_.json`, federations)
  return "fetched"
}

async function main() {
  const requested = (
    process.env.IBIS_SEASONS ??
    (process.argv.length > 2 ? process.argv.slice(2).join(",") : "")
  )
    .split(",")
    .map((value) => seasonLabel(value.trim()))
    .filter(Boolean)
  const labels = requested.length ? requested : DEFAULT_SEASONS

  const seasons = await ibisGet<SeasonRow[]>("/v2/api/public/seasons/")
  const byLabel = new Map(seasons.map((row) => [seasonLabel(row.Name), row]))
  const targets: SeasonRow[] = []
  for (const label of labels) {
    const row = byLabel.get(label)
    if (!row) throw new Error(`Unknown season ${label}`)
    targets.push(row)
  }

  const federations = await ibisGet<FederationRow[]>(
    "/v2/api/public/federations"
  )
  const counts: SeasonCounts[] = []
  const startedAt = Date.now()

  for (const season of targets) {
    const label = seasonLabel(season.Name)
    const raw = `${RAW_ROOT}/${label}`
    const countsForSeason: SeasonCounts = {
      label,
      seasonId: season.SeasonID,
      senior: 0,
      skipped: 0,
      fetched: 0,
      failed: 0,
      missing: 0,
    }
    counts.push(countsForSeason)

    const marker = await readJson<{ competitions: number[] }>(
      `${raw}/.collector-done.json`
    )
    if (marker && !FORCE) {
      let complete = true
      for (const id of marker.competitions) {
        const files = STAT_FILES(id)
        for (const name of Object.values(files)) {
          if (!(await exists(`${raw}/${id}/${name}`))) {
            complete = false
            break
          }
        }
        if (!complete) break
      }
      if (complete) {
        countsForSeason.senior = marker.competitions.length
        countsForSeason.skipped = marker.competitions.length
        console.log(
          `${label}: complete, skipped ${marker.competitions.length} competitions`
        )
        continue
      }
    }

    const listing = new Map<number, CompetitionRow>()
    const federationRows = new Map<number, CompetitionRow[]>()
    await pool(federations, CONCURRENCY, async (federation) => {
      const path = `/v2/api/public/seasons/${season.SeasonID}/federations/${federation.FederationID}/competitions`
      try {
        const rows = (await request<CompetitionRow[]>(path)) ?? []
        federationRows.set(federation.FederationID, rows)
        for (const row of rows) {
          if (!listing.has(row.CompetitionID)) {
            listing.set(row.CompetitionID, {
              ...row,
              FederationID: federation.FederationID,
            })
          }
        }
      } catch (error) {
        countsForSeason.failed += 1
        federationRows.set(federation.FederationID, [])
        console.log(
          `${label}: federation ${federation.FederationID} failed: ${String(error).slice(0, 120)}`
        )
      }
    })

    await mkdir(`${raw}/federations`, { recursive: true })
    for (const [federationId, rows] of federationRows) {
      await writeJson(`${raw}/federations/${federationId}.json`, rows)
    }
    const competitions = [...listing.values()]
    await writeJson(`${raw}/competitions.json`, competitions)
    await writeJson(`${raw}/federations_.json`, federations)

    const senior = competitions.filter(isSenior)
    countsForSeason.senior = senior.length
    if (ENUMERATE_ONLY) {
      console.log(
        `${label}: ${competitions.length} competitions, ${senior.length} senior`
      )
      continue
    }

    const collected = new Set<number>()
    let done = 0
    await pool(senior, CONCURRENCY, async (row) => {
      try {
        const state = await fetchCompetition(row, raw, federations)
        if (state === "skipped") countsForSeason.skipped += 1
        else if (state === "missing") {
          countsForSeason.missing += 1
          console.log(`${label}: ${row.CompetitionID} ${row.Name}: no metadata`)
        } else countsForSeason.fetched += 1
        if (state !== "missing") collected.add(row.CompetitionID)
      } catch (error) {
        countsForSeason.failed += 1
        console.log(
          `${label}: ${row.CompetitionID} ${row.Name} failed: ${String(error).slice(0, 120)}`
        )
      } finally {
        done += 1
        if (done % 25 === 0 || done === senior.length) {
          console.log(
            `${label}: ${done}/${senior.length} competitions (${countsForSeason.fetched} fetched, ${countsForSeason.skipped} cached, ${countsForSeason.failed} failed)`
          )
        }
      }
    })

    if (countsForSeason.failed === 0) {
      await writeJson(`${raw}/.collector-done.json`, {
        seasonId: season.SeasonID,
        competitions: [...collected],
        missingMetadata: countsForSeason.missing,
        completedAt: new Date().toISOString(),
      })
    }

    console.log(
      `${label}: ${senior.length} senior competitions, ${countsForSeason.fetched} fetched, ${countsForSeason.skipped} cached, ${countsForSeason.missing} without data, ${countsForSeason.failed} failed`
    )
  }

  console.table(counts)
  const minutes = ((Date.now() - startedAt) / 60_000).toFixed(1)
  console.log(`done in ${minutes} min`)
  if (counts.some((row) => row.failed > 0)) process.exitCode = 1
}

await main()
