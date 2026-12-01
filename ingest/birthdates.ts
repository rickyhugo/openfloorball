import { eq, sql } from "drizzle-orm"
import { getDb } from "../src/lib/db/client"
import { player } from "../src/lib/db/schema"

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"
const FLIIGA_COOKIE = process.env.FLIIGA_COOKIE ?? ""
const LIMIT = Number(process.env.LIMIT ?? 0)
const COUNTRY = (process.env.COUNTRY ?? "all").toLowerCase()
const db = getDb()

type UpdateResult = "updated" | "same" | "conflict" | "failed"

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function nameKey(value: string) {
  return normalize(value).split(" ").sort().join(" ")
}

async function updateBirthDate(
  id: string,
  date: string
): Promise<UpdateResult> {
  const [current] = await db
    .select({ birthDate: player.birthDate })
    .from(player)
    .where(eq(player.id, id))
  if (!current) return "failed"
  if (current.birthDate === date) return "same"
  if (current.birthDate) return "conflict"
  await db.update(player).set({ birthDate: date }).where(eq(player.id, id))
  return "updated"
}

function tally(results: UpdateResult[]) {
  return results.reduce(
    (acc, result) => {
      acc[result] += 1
      return acc
    },
    { updated: 0, same: 0, conflict: 0, failed: 0 }
  )
}

async function fetchText(url: string) {
  const response = await fetch(url, { headers: { "user-agent": UA } })
  if (!response.ok) throw new Error(`${url} -> ${response.status}`)
  return response.text()
}

async function fliigaJson(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://fliiga.com/",
        ...(FLIIGA_COOKIE ? { Cookie: FLIIGA_COOKIE } : {}),
      },
    })
    if (response.ok) {
      const text = await response.text()
      try {
        return JSON.parse(text)
      } catch {
        // Anti-bot interstitial. Fall through.
      }
    }
  } catch {
    // Network failure. Fall through.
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

type FliigaRow = {
  torneopal_id?: string
  birth_date?: string | null
}

const FI_SEASONS = [
  "2021-2022",
  "2022-2023",
  "2023-2024",
  "2024-2025",
  "2025-2026",
  "2026-2027",
]
const FI_SERIES = ["miehet", "naiset"]
const FI_ACTIONS = ["fliiga_scoreboard_points", "fliiga_scoreboard_goalkeepers"]

async function loadFinland() {
  const dates = new Map<string, string>()
  for (const season of FI_SEASONS) {
    for (const series of FI_SERIES) {
      for (const action of FI_ACTIONS) {
        const url =
          "https://fliiga.com/wp-admin/admin-ajax.php" +
          `?action=${action}&season=${season}&phase=&series=${series}&lang=en`
        try {
          const rows = (await fliigaJson(url)) as FliigaRow[]
          let added = 0
          for (const row of rows) {
            if (!row.torneopal_id) continue
            if (!/^\d{4}-\d{2}-\d{2}$/.test(row.birth_date ?? "")) continue
            dates.set(String(row.torneopal_id), String(row.birth_date))
            added += 1
          }
          console.log(
            `FI ${season} ${series} ${action}: ${rows.length} rows, ${added} dates`
          )
        } catch (error) {
          console.log(
            `FI ${season} ${series} ${action}: failed ${String(error)}`
          )
        }
      }
    }
  }
  const players = await db
    .select({
      id: player.id,
      externalId: player.externalId,
      birthDate: player.birthDate,
    })
    .from(player)
    .where(eq(player.source, "fliiga"))
  const results: UpdateResult[] = []
  for (const row of players) {
    const date = dates.get(row.externalId)
    if (!date) continue
    if (row.birthDate === date) {
      results.push("same")
      continue
    }
    if (row.birthDate) {
      results.push("conflict")
      continue
    }
    await db
      .update(player)
      .set({ birthDate: date })
      .where(eq(player.id, row.id))
    results.push("updated")
  }
  console.log(
    `FI players: ${players.length}, source dates: ${dates.size}, ${JSON.stringify(tally(results))}`
  )
}

type RegistryEntry = { name: string; url: string }

async function loadLatvia() {
  const response = await fetch(
    "https://www.floorball.lv/ajax/ajax_lfs_speletaju_registrs.php",
    { headers: { "user-agent": UA } }
  )
  if (!response.ok) throw new Error(`LV registry -> ${response.status}`)
  const registry = (await response.json()) as { aaData: unknown[][] }
  const byName = new Map<string, RegistryEntry[]>()
  for (const row of registry.aaData) {
    const html = String(row[1])
    const surname = html.replace(/<[^>]*>/g, "").trim()
    const first = String(row[2]).trim()
    const url = html.match(/href="([^"]+)"/)?.[1]
    if (!url || !first || !surname) continue
    const key = normalize(`${first} ${surname}`)
    const list = byName.get(key) ?? []
    list.push({ name: `${first} ${surname}`, url })
    byName.set(key, list)
  }
  const dbPlayers = await db.execute(sql`
    select p.id, p.name
    from player p
    join player_competition_stat pcs on pcs.player_id = p.id
    join season s on s.id = pcs.season_id
    join competition c on c.id = s.competition_id
    where c.country_id = 'LV' and p.source = 'fc'
    group by p.id, p.name
  `)
  const byDbName = new Map<string, Array<{ id: string; name: string }>>()
  for (const row of dbPlayers.rows) {
    const key = normalize(String(row.name))
    const list = byDbName.get(key) ?? []
    list.push({ id: String(row.id), name: String(row.name) })
    byDbName.set(key, list)
  }
  const candidates: Array<{ id: string; name: string; url: string }> = []
  for (const [key, list] of byDbName) {
    if (list.length !== 1) continue
    const registryList = byName.get(key) ?? []
    if (registryList.length !== 1) continue
    candidates.push({
      id: list[0].id,
      name: list[0].name,
      url: registryList[0].url,
    })
  }
  console.log(
    `LV registry: ${registry.aaData.length}, db: ${dbPlayers.rows.length}, candidates: ${candidates.length}`
  )
  const selected = LIMIT > 0 ? candidates.slice(0, LIMIT) : candidates
  const results: UpdateResult[] = []
  const queue = [...selected]
  let done = 0
  async function worker() {
    for (;;) {
      const item = queue.shift()
      if (!item) return
      try {
        const html = await fetchText(item.url)
        const date = html.match(
          /Dzimš\. diena<\/td>\s*<td>(\d{4}-\d{2}-\d{2})<\/td>/
        )?.[1]
        if (!date) {
          results.push("failed")
        } else {
          results.push(await updateBirthDate(item.id, date))
        }
      } catch {
        results.push("failed")
      }
      done += 1
      if (done % 50 === 0) console.log(`LV ${done}/${selected.length}`)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  console.log(
    `LV selected: ${selected.length}, ${JSON.stringify(tally(results))}`
  )
}

async function loadSlovakia() {
  const BASE = "https://www.szfb.sk"
  const leaguePaths = [
    "/sk/stats/teams/1241/florbalova-extraliga-muzov",
    "/sk/stats/teams/1242/hyundai-extraliga-zien",
    "/sk/stats/teams/1164/florbalova-extraliga-muzov",
    "/sk/stats/teams/1165/hyundai-extraliga-zien",
  ]
  const teamUrls = new Set<string>()
  for (const path of leaguePaths) {
    const html = await fetchText(BASE + path)
    for (const match of html.matchAll(/href="(\/sk\/stats\/teams\/[^"]+)"/g)) {
      teamUrls.add(BASE + match[1])
    }
  }
  const playerUrls = new Map<string, string>()
  for (const teamUrl of teamUrls) {
    try {
      const html = await fetchText(teamUrl)
      for (const match of html.matchAll(
        /href="(\/sk\/stats\/players\/[^"]+\/player\/(\d+)\/([a-z0-9-]+))"/g
      )) {
        const parts = match[3].split("-").filter(Boolean)
        if (parts.length < 2) continue
        playerUrls.set(
          BASE + match[1],
          `${parts.slice(1).join(" ")} ${parts[0]}`
        )
      }
    } catch {
      console.log(`SK team failed: ${teamUrl}`)
    }
  }
  const queue = [...playerUrls.entries()].map(([url, name]) => ({ url, name }))
  const byName = new Map<string, Array<{ date: string }>>()
  let done = 0
  async function worker() {
    for (;;) {
      const item = queue.shift()
      if (!item) return
      try {
        const html = await fetchText(item.url)
        const match = html.match(
          /Narodenie\s*<br\s*\/?>\s*<b>(\d{2})\.(\d{2})\.(\d{4})<\/b>/
        )
        if (match) {
          const date = `${match[3]}-${match[2]}-${match[1]}`
          const key = nameKey(item.name)
          const list = byName.get(key) ?? []
          if (!list.some((entry) => entry.date === date)) list.push({ date })
          byName.set(key, list)
        }
      } catch {
        // Skip failed player page.
      }
      done += 1
      if (done % 50 === 0) console.log(`SK ${done}/${playerUrls.size}`)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  console.log(
    `SK teams: ${teamUrls.size}, player pages: ${playerUrls.size}, names with dates: ${byName.size}`
  )
  const dbPlayers = await db.execute(sql`
    select p.id, p.name
    from player p
    join player_competition_stat pcs on pcs.player_id = p.id
    join season s on s.id = pcs.season_id
    join competition c on c.id = s.competition_id
    where c.country_id = 'SK' and p.source = 'fc'
    group by p.id, p.name
  `)
  const byDbName = new Map<string, Array<{ id: string; name: string }>>()
  for (const row of dbPlayers.rows) {
    const key = nameKey(String(row.name))
    const list = byDbName.get(key) ?? []
    list.push({ id: String(row.id), name: String(row.name) })
    byDbName.set(key, list)
  }
  const candidates: Array<{ id: string; name: string; date: string }> = []
  for (const [key, list] of byDbName) {
    if (list.length !== 1) continue
    const source = byName.get(key) ?? []
    if (source.length !== 1) continue
    candidates.push({
      id: list[0].id,
      name: list[0].name,
      date: source[0].date,
    })
  }
  console.log(
    `SK db: ${dbPlayers.rows.length}, candidates: ${candidates.length}`
  )
  const selected = LIMIT > 0 ? candidates.slice(0, LIMIT) : candidates
  const results: UpdateResult[] = []
  for (const item of selected) {
    results.push(await updateBirthDate(item.id, item.date))
  }
  console.log(
    `SK selected: ${selected.length}, ${JSON.stringify(tally(results))}`
  )
}

console.log("Birth date enrichment")
if (COUNTRY === "all" || COUNTRY === "fi") await loadFinland()
if (COUNTRY === "all" || COUNTRY === "lv") await loadLatvia()
if (COUNTRY === "all" || COUNTRY === "sk") await loadSlovakia()
console.log(
  "Skipped CZ: public profiles expose birth year only and are Cloudflare-protected"
)
console.log("Skipped CH: no public birth date in the myapp player data")
console.log("Skipped DE: Saisonmanager gates player birth dates")
