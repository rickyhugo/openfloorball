import type { APIRoute } from "astro"
import { getTeamPreview } from "@/lib/db/queries"

export const prerender = false

const TTL = 60_000
const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60",
}

type TeamPreview = NonNullable<Awaited<ReturnType<typeof getTeamPreview>>>
type CacheEntry = { expires: number; value: TeamPreview | null }
const cache = new Map<string, CacheEntry>()

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers })
}

export const GET: APIRoute = async ({ params }) => {
  const competition = params.competition
  const team = params.team
  if (!competition || !team) return json({ error: "missing_team" }, 400)

  const key = `${competition}/${team}`
  const now = Date.now()
  const cached = cache.get(key)
  let data: TeamPreview | null

  if (cached && cached.expires > now) {
    data = cached.value
  } else {
    try {
      data = await getTeamPreview(competition, team)
      cache.set(key, { expires: now + TTL, value: data })
    } catch (error) {
      console.error("team preview failed", error)
      return json({ error: "preview_failed" }, 500)
    }
  }

  if (!data) return json({ error: "not_found" }, 404)

  const finished = data.games.flatMap((game) => {
    if (game.status !== "finished") return []
    const homeScore = game.homeScore
    const awayScore = game.awayScore
    if (homeScore === null || awayScore === null) return []

    const home = game.homeTeamSeasonId === data.teamSeasonId
    const own = home ? homeScore : awayScore
    const opponentScore = home ? awayScore : homeScore
    const outcome = own > opponentScore ? "W" : own < opponentScore ? "L" : "D"

    return [
      {
        opponent: home ? game.awayName : game.homeName,
        home,
        score: `${homeScore}-${awayScore}`,
        outcome,
        startsAt: game.startsAt?.toISOString() ?? null,
      },
    ]
  })
  const results = finished.slice(-5).reverse()

  const next = data.games.find((game) => game.status === "scheduled")
  const nextGame = next
    ? {
        opponent:
          next.homeTeamSeasonId === data.teamSeasonId
            ? next.awayName
            : next.homeName,
        home: next.homeTeamSeasonId === data.teamSeasonId,
        startsAt: next.startsAt?.toISOString() ?? null,
        venue: next.venue,
      }
    : null

  return json({
    kind: "team",
    externalId: data.teamExternalId,
    name: data.clubName,
    teamName: data.teamName,
    club: data.clubName,
    competition: data.competitionName,
    competitionExternalId: data.competitionExternalId,
    seasonLabel: data.seasonLabel,
    standing: data.standing,
    results,
    nextGame,
  })
}
