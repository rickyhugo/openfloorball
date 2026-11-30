import { getDb } from "../../src/lib/db/client"
import {
  club,
  competition,
  country,
  game,
  goalieCompetitionStat,
  player,
  playerCompetitionStat,
  rosterEntry,
  season,
  teamSeason,
  teamSeasonStat,
} from "../../src/lib/db/schema"
import { ensureSearch, refreshSearch } from "../search-schema"

export type ExternalTeam = {
  externalId: string
  name: string
  shortName?: string | null
}

export type ExternalGame = {
  externalId: string
  startsAt: string
  homeTeamId: string
  awayTeamId: string
  homeScore: number | null
  awayScore: number | null
  status: "finished" | "scheduled"
  decidedBy?: "regulation" | "overtime" | "shootout" | null
  round?: string | null
  venue?: string | null
}

export type ExternalPlayer = {
  externalId: string
  name: string
  teamExternalId: string
  imageUrl?: string | null
  matches: number
  goals: number
  assists: number
  points: number
  penaltyMinutes: number
  plusMinus?: number | null
  shots?: number | null
  blocks?: number | null
}

export type ExternalGoalie = {
  externalId: string
  name: string
  teamExternalId: string
  imageUrl?: string | null
  matches: number
  shotsAgainst?: number | null
  goalsAgainst?: number | null
  savePercentage?: number | null
  cleanSheets?: number | null
}

export type ExternalStanding = {
  teamId: string
  position: number
  played: number
  wins: number
  overtimeWins: number
  overtimeLosses: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  points: number
}

export type ExternalLeague = {
  source: string
  country: { id: string; name: string }
  competition: {
    externalId: string
    name: string
    categoryName?: string | null
    gender: "men" | "women"
  }
  seasonLabel: string
  teams: ExternalTeam[]
  games: ExternalGame[]
  standings: ExternalStanding[]
  players?: ExternalPlayer[]
  goalies?: ExternalGoalie[]
}

export function normalizeSpacedName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

export function normalizeName(value: string) {
  return normalizeSpacedName(value).replace(/ /g, "")
}

export function slugify(value: string) {
  return normalizeSpacedName(value).replace(/ /g, "-")
}

export function number(value: string) {
  const parsed = Number(value.replace(/[^0-9-]/g, ""))
  return Number.isFinite(parsed) ? parsed : 0
}

export const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
}

export function seasonYear(month: number) {
  return month >= 7 ? 2026 : 2027
}

export async function upsertPlayer(
  source: string,
  seasonId: string,
  teamSeasonId: string,
  entry: { externalId: string; name: string; imageUrl?: string | null }
) {
  const db = getDb()
  const [playerRow] = await db
    .insert(player)
    .values({
      source,
      externalId: entry.externalId,
      name: entry.name,
      imageUrl: entry.imageUrl ?? null,
    })
    .onConflictDoUpdate({
      target: [player.source, player.externalId],
      set: { name: entry.name, imageUrl: entry.imageUrl ?? null },
    })
    .returning({ id: player.id })

  await db
    .insert(rosterEntry)
    .values({ seasonId, teamSeasonId, playerId: playerRow.id })
    .onConflictDoNothing()

  return playerRow.id
}

export async function loadExternalLeague(league: ExternalLeague) {
  const db = getDb()
  const competitionSlug = `${slugify(league.competition.name)}-${league.competition.externalId}`
  const categoryName =
    league.competition.categoryName ?? league.competition.name

  await db
    .insert(country)
    .values({ id: league.country.id, name: league.country.name })
    .onConflictDoUpdate({
      target: country.id,
      set: { name: league.country.name },
    })

  const [competitionRow] = await db
    .insert(competition)
    .values({
      countryId: league.country.id,
      slug: competitionSlug,
      name: league.competition.name,
      categoryName,
      gender: league.competition.gender,
      kind: "league",
      source: league.source,
      externalId: league.competition.externalId,
    })
    .onConflictDoUpdate({
      target: [competition.source, competition.externalId],
      set: {
        countryId: league.country.id,
        slug: competitionSlug,
        name: league.competition.name,
        categoryName,
        gender: league.competition.gender,
        kind: "league",
      },
    })
    .returning({ id: competition.id })

  const [seasonRow] = await db
    .insert(season)
    .values({
      competitionId: competitionRow.id,
      label: league.seasonLabel,
      phase: "regular_season",
    })
    .onConflictDoUpdate({
      target: [season.competitionId, season.label, season.phase],
      set: { label: league.seasonLabel },
    })
    .returning({ id: season.id })

  const clubIds = new Map<string, string>()
  for (const team of league.teams) {
    const clubSlug = `${slugify(team.name)}-${team.externalId}`
    const [clubRow] = await db
      .insert(club)
      .values({
        countryId: league.country.id,
        slug: clubSlug,
        name: team.name,
        source: league.source,
        externalId: team.externalId,
      })
      .onConflictDoUpdate({
        target: [club.source, club.externalId],
        set: { name: team.name, slug: clubSlug },
      })
      .returning({ id: club.id })
    clubIds.set(team.externalId, clubRow.id)
  }

  const teamSeasonIds = new Map<string, string>()
  for (const team of league.teams) {
    const [teamRow] = await db
      .insert(teamSeason)
      .values({
        seasonId: seasonRow.id,
        clubId: clubIds.get(team.externalId)!,
        name: team.name,
        shortName: team.shortName ?? null,
        source: league.source,
        externalId: team.externalId,
      })
      .onConflictDoUpdate({
        target: [teamSeason.seasonId, teamSeason.source, teamSeason.externalId],
        set: {
          clubId: clubIds.get(team.externalId)!,
          name: team.name,
          shortName: team.shortName ?? null,
        },
      })
      .returning({ id: teamSeason.id })
    teamSeasonIds.set(team.externalId, teamRow.id)
  }

  for (const standing of league.standings) {
    const teamId = teamSeasonIds.get(standing.teamId)
    if (!teamId) continue
    await db
      .insert(teamSeasonStat)
      .values({
        seasonId: seasonRow.id,
        teamSeasonId: teamId,
        position: standing.position,
        played: standing.played,
        wins: standing.wins,
        overtimeWins: standing.overtimeWins,
        overtimeLosses: standing.overtimeLosses,
        losses: standing.losses,
        goalsFor: standing.goalsFor,
        goalsAgainst: standing.goalsAgainst,
        points: standing.points,
      })
      .onConflictDoUpdate({
        target: [teamSeasonStat.seasonId, teamSeasonStat.teamSeasonId],
        set: {
          position: standing.position,
          played: standing.played,
          wins: standing.wins,
          overtimeWins: standing.overtimeWins,
          overtimeLosses: standing.overtimeLosses,
          losses: standing.losses,
          goalsFor: standing.goalsFor,
          goalsAgainst: standing.goalsAgainst,
          points: standing.points,
        },
      })
  }

  for (const match of league.games) {
    const homeId = teamSeasonIds.get(match.homeTeamId)
    const awayId = teamSeasonIds.get(match.awayTeamId)
    if (!homeId || !awayId) continue
    await db
      .insert(game)
      .values({
        seasonId: seasonRow.id,
        round: match.round ?? null,
        startsAt: new Date(match.startsAt),
        status: match.status,
        homeTeamSeasonId: homeId,
        awayTeamSeasonId: awayId,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        decidedBy: match.decidedBy ?? null,
        venue: match.venue ?? null,
        source: league.source,
        externalId: match.externalId,
      })
      .onConflictDoUpdate({
        target: [game.source, game.externalId],
        set: {
          round: match.round ?? null,
          startsAt: new Date(match.startsAt),
          status: match.status,
          homeTeamSeasonId: homeId,
          awayTeamSeasonId: awayId,
          homeScore: match.homeScore,
          awayScore: match.awayScore,
          decidedBy: match.decidedBy ?? null,
          venue: match.venue ?? null,
          fetchedAt: new Date(),
        },
      })
  }

  for (const entry of league.players ?? []) {
    const teamSeasonId = teamSeasonIds.get(entry.teamExternalId)
    if (!teamSeasonId) continue
    const playerId = await upsertPlayer(
      league.source,
      seasonRow.id,
      teamSeasonId,
      entry
    )

    await db
      .insert(playerCompetitionStat)
      .values({
        seasonId: seasonRow.id,
        teamSeasonId,
        playerId,
        matches: entry.matches,
        goals: entry.goals,
        assists: entry.assists,
        points: entry.points,
        penaltyMinutes: entry.penaltyMinutes,
        plusMinus: entry.plusMinus ?? null,
        shots: entry.shots ?? null,
        blocks: entry.blocks ?? null,
      })
      .onConflictDoUpdate({
        target: [
          playerCompetitionStat.seasonId,
          playerCompetitionStat.teamSeasonId,
          playerCompetitionStat.playerId,
        ],
        set: {
          matches: entry.matches,
          goals: entry.goals,
          assists: entry.assists,
          points: entry.points,
          penaltyMinutes: entry.penaltyMinutes,
          plusMinus: entry.plusMinus ?? null,
          shots: entry.shots ?? null,
          blocks: entry.blocks ?? null,
          fetchedAt: new Date(),
        },
      })
  }

  for (const entry of league.goalies ?? []) {
    const teamSeasonId = teamSeasonIds.get(entry.teamExternalId)
    if (!teamSeasonId) continue
    const playerId = await upsertPlayer(
      league.source,
      seasonRow.id,
      teamSeasonId,
      entry
    )

    await db
      .insert(goalieCompetitionStat)
      .values({
        seasonId: seasonRow.id,
        teamSeasonId,
        playerId,
        matches: entry.matches,
        shotsAgainst: entry.shotsAgainst ?? null,
        goalsAgainst: entry.goalsAgainst ?? null,
        savePercentage: entry.savePercentage ?? null,
        cleanSheets: entry.cleanSheets ?? null,
      })
      .onConflictDoUpdate({
        target: [
          goalieCompetitionStat.seasonId,
          goalieCompetitionStat.teamSeasonId,
          goalieCompetitionStat.playerId,
        ],
        set: {
          matches: entry.matches,
          shotsAgainst: entry.shotsAgainst ?? null,
          goalsAgainst: entry.goalsAgainst ?? null,
          savePercentage: entry.savePercentage ?? null,
          cleanSheets: entry.cleanSheets ?? null,
          fetchedAt: new Date(),
        },
      })
  }

  await ensureSearch()
  await refreshSearch()

  return {
    competitionId: competitionRow.id,
    teams: league.teams.length,
    games: league.games.length,
    standings: league.standings.length,
    players: league.players?.length ?? 0,
  }
}
