import type { APIRoute } from "astro"
import { getPlayer } from "@/lib/db/queries"

export const prerender = false

const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers })
}

export const GET: APIRoute = async ({ params }) => {
  const externalId = params.id
  if (!externalId) return json({ error: "missing_id" }, 400)

  try {
    const data = await getPlayer(externalId)
    if (!data) return json({ error: "not_found" }, 404)

    const { person, rows } = data
    const seasonLabel = rows[0]?.seasonLabel ?? null
    const latest = seasonLabel
      ? rows.filter((row) => row.seasonLabel === seasonLabel).slice(0, 3)
      : []

    return json({
      kind: "player",
      externalId: person.externalId,
      name: person.name,
      imageUrl: person.imageUrl,
      position: person.position,
      seasonLabel,
      rows: latest.map((row) => ({
        club: row.clubName,
        competition: row.competitionName,
        competitionExternalId: row.competitionExternalId,
        teamExternalId: row.teamExternalId,
        matches: row.matches ?? row.goalieMatches ?? 0,
        goals: row.goals ?? 0,
        assists: row.assists ?? 0,
        points: row.points ?? 0,
        penaltyMinutes: row.penaltyMinutes ?? 0,
        savePercentage: row.savePercentage,
      })),
    })
  } catch (error) {
    console.error("player preview failed", error)
    return json({ error: "preview_failed" }, 500)
  }
}
