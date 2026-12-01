import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { getDb } from "./client"
import { fillIbisPositions, getIbisPlayerProfile } from "../player-positions"
import { ageFromBirthDate } from "../age"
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
} from "./schema"

const homeTeam = alias(teamSeason, "home_team")
const awayTeam = alias(teamSeason, "away_team")
const homeClub = alias(club, "home_club")
const awayClub = alias(club, "away_club")

const gameFields = {
  externalId: game.externalId,
  round: game.round,
  startsAt: game.startsAt,
  status: game.status,
  homeScore: game.homeScore,
  awayScore: game.awayScore,
  decidedBy: game.decidedBy,
  venue: game.venue,
  homeName: homeClub.name,
  awayName: awayClub.name,
  homeTeamExternalId: homeTeam.externalId,
  awayTeamExternalId: awayTeam.externalId,
}

export async function listCompetitions() {
  const db = getDb()
  return db
    .select({
      externalId: competition.externalId,
      name: competition.name,
      categoryName: competition.categoryName,
      regionName: competition.regionName,
      gender: competition.gender,
      countryId: competition.countryId,
      countryName: country.name,
      seasonLabel: season.label,
    })
    .from(competition)
    .innerJoin(country, eq(country.id, competition.countryId))
    .innerJoin(season, eq(season.competitionId, competition.id))
    .where(eq(season.phase, "regular_season"))
    .orderBy(asc(competition.categoryName), asc(competition.name))
}

function normalizeCompetitionText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const competitionTokenAliases: Record<string, string> = {
  herrar: "herr",
  damer: "dam",
  div: "division",
  division: "division",
}

function competitionFamilyKey({
  source,
  countryId,
  name,
  regionName,
}: {
  source: string
  countryId: string
  name: string
  regionName: string | null
}) {
  const tokens = [
    ...new Set(
      normalizeCompetitionText(name)
        .split(" ")
        .filter(Boolean)
        .map((token) => competitionTokenAliases[token] ?? token)
    ),
  ].sort()
  return [
    source,
    countryId,
    normalizeCompetitionText(regionName ?? ""),
    tokens.join(" "),
  ].join("\u0000")
}

export async function getCompetition(externalId: string, seasonLabel?: string) {
  const db = getDb()
  const [identity] = await db
    .select({
      competitionId: competition.id,
      name: competition.name,
      categoryName: competition.categoryName,
      gender: competition.gender,
      logoUrl: competition.logoUrl,
      source: competition.source,
      countryId: competition.countryId,
      countryName: country.name,
      regionName: competition.regionName,
    })
    .from(competition)
    .innerJoin(country, eq(country.id, competition.countryId))
    .where(eq(competition.externalId, externalId))
    .limit(1)

  if (!identity) return null

  const leagueRows = await db
    .select({
      id: competition.id,
      externalId: competition.externalId,
      name: competition.name,
      regionName: competition.regionName,
      source: competition.source,
      countryId: competition.countryId,
    })
    .from(competition)
    .where(
      and(
        eq(competition.source, identity.source),
        eq(competition.countryId, identity.countryId)
      )
    )

  const familyKey = competitionFamilyKey(identity)
  const siblings = leagueRows.filter(
    (row) => competitionFamilyKey(row) === familyKey
  )
  const siblingsById = new Map(siblings.map((row) => [row.id, row]))

  const seasonRows = await db
    .select({
      id: season.id,
      label: season.label,
      competitionId: season.competitionId,
    })
    .from(season)
    .where(
      and(
        inArray(
          season.competitionId,
          siblings.map((row) => row.id)
        ),
        eq(season.phase, "regular_season")
      )
    )
    .orderBy(desc(season.label), desc(season.createdAt))

  const labels = [...new Set(seasonRows.map((row) => row.label))]
  const selectedLabel =
    seasonLabel && labels.includes(seasonLabel) ? seasonLabel : labels[0]
  const identityRegion = normalizeCompetitionText(identity.regionName ?? "")
  const selected =
    seasonRows.find(
      (row) =>
        row.label === selectedLabel &&
        row.competitionId === identity.competitionId
    ) ??
    seasonRows.find(
      (row) =>
        row.label === selectedLabel &&
        normalizeCompetitionText(
          siblingsById.get(row.competitionId)?.regionName ?? ""
        ) === identityRegion
    ) ??
    seasonRows.find((row) => row.label === selectedLabel) ??
    seasonRows[0]
  if (!selected) return null

  const record = {
    ...identity,
    seasonId: selected.id,
    seasonLabel: selected.label,
    seasonCompetitionExternalId:
      siblingsById.get(selected.competitionId)?.externalId ?? externalId,
    seasons: labels,
  }

  const standings = await db
    .select({
      position: teamSeasonStat.position,
      teamId: teamSeason.id,
      teamExternalId: teamSeason.externalId,
      teamName: club.name,
      shortName: teamSeason.shortName,
      played: teamSeasonStat.played,
      regulationWins: teamSeasonStat.wins,
      overtimeWins: teamSeasonStat.overtimeWins,
      overtimeLosses: teamSeasonStat.overtimeLosses,
      regulationLosses: teamSeasonStat.losses,
      goalsFor: teamSeasonStat.goalsFor,
      goalsAgainst: teamSeasonStat.goalsAgainst,
      points: teamSeasonStat.points,
    })
    .from(teamSeasonStat)
    .innerJoin(teamSeason, eq(teamSeason.id, teamSeasonStat.teamSeasonId))
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .where(eq(teamSeasonStat.seasonId, record.seasonId))
    .orderBy(asc(teamSeasonStat.position))

  const games = await db
    .select({ ...gameFields })
    .from(game)
    .innerJoin(homeTeam, eq(homeTeam.id, game.homeTeamSeasonId))
    .innerJoin(awayTeam, eq(awayTeam.id, game.awayTeamSeasonId))
    .innerJoin(homeClub, eq(homeClub.id, homeTeam.clubId))
    .innerJoin(awayClub, eq(awayClub.id, awayTeam.clubId))
    .where(eq(game.seasonId, record.seasonId))
    .orderBy(asc(game.startsAt))

  const leaders = await db
    .select({
      playerName: player.name,
      playerExternalId: player.externalId,
      clubName: club.name,
      matches: playerCompetitionStat.matches,
      goals: playerCompetitionStat.goals,
      assists: playerCompetitionStat.assists,
      points: playerCompetitionStat.points,
      penaltyMinutes: playerCompetitionStat.penaltyMinutes,
    })
    .from(playerCompetitionStat)
    .innerJoin(player, eq(player.id, playerCompetitionStat.playerId))
    .innerJoin(
      teamSeason,
      eq(teamSeason.id, playerCompetitionStat.teamSeasonId)
    )
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .where(eq(playerCompetitionStat.seasonId, record.seasonId))
    .orderBy(
      desc(playerCompetitionStat.points),
      desc(playerCompetitionStat.goals),
      asc(player.name)
    )

  const goalies = await db
    .select({
      playerName: player.name,
      playerExternalId: player.externalId,
      clubName: club.name,
      matches: goalieCompetitionStat.matches,
      shotsAgainst: goalieCompetitionStat.shotsAgainst,
      goalsAgainst: goalieCompetitionStat.goalsAgainst,
      savePercentage: goalieCompetitionStat.savePercentage,
      cleanSheets: goalieCompetitionStat.cleanSheets,
    })
    .from(goalieCompetitionStat)
    .innerJoin(player, eq(player.id, goalieCompetitionStat.playerId))
    .innerJoin(
      teamSeason,
      eq(teamSeason.id, goalieCompetitionStat.teamSeasonId)
    )
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .where(eq(goalieCompetitionStat.seasonId, record.seasonId))
    .orderBy(
      desc(goalieCompetitionStat.cleanSheets),
      desc(goalieCompetitionStat.savePercentage),
      desc(goalieCompetitionStat.matches)
    )
    .limit(12)

  return { ...record, standings, games, leaders, goalies }
}

export async function getTeam(
  competitionExternalId: string,
  teamExternalId: string
) {
  const db = getDb()
  const [record] = await db
    .select({
      teamSeasonId: teamSeason.id,
      teamName: teamSeason.name,
      teamExternalId: teamSeason.externalId,
      clubName: club.name,
      competitionExternalId: competition.externalId,
      competitionName: competition.name,
      categoryName: competition.categoryName,
      source: competition.source,
      countryId: competition.countryId,
      countryName: country.name,
      seasonId: season.id,
      seasonLabel: season.label,
    })
    .from(teamSeason)
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .innerJoin(season, eq(season.id, teamSeason.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .innerJoin(country, eq(country.id, competition.countryId))
    .where(
      and(
        eq(competition.externalId, competitionExternalId),
        eq(teamSeason.externalId, teamExternalId)
      )
    )
    .orderBy(desc(season.label))
    .limit(1)

  if (!record) return null

  const [standing] = await db
    .select({
      position: teamSeasonStat.position,
      played: teamSeasonStat.played,
      wins: teamSeasonStat.wins,
      overtimeWins: teamSeasonStat.overtimeWins,
      overtimeLosses: teamSeasonStat.overtimeLosses,
      losses: teamSeasonStat.losses,
      goalsFor: teamSeasonStat.goalsFor,
      goalsAgainst: teamSeasonStat.goalsAgainst,
      points: teamSeasonStat.points,
      powerPlayGoals: teamSeasonStat.powerPlayGoals,
      boxPlayGoals: teamSeasonStat.boxPlayGoals,
      penaltyMinutes: teamSeasonStat.penaltyMinutes,
      attendanceAverage: teamSeasonStat.attendanceAverage,
    })
    .from(teamSeasonStat)
    .where(
      and(
        eq(teamSeasonStat.seasonId, record.seasonId),
        eq(teamSeasonStat.teamSeasonId, record.teamSeasonId)
      )
    )
    .limit(1)

  const roster = await db
    .select({
      playerName: player.name,
      playerExternalId: player.externalId,
      imageUrl: player.imageUrl,
      position: player.position,
      matches: playerCompetitionStat.matches,
      goals: playerCompetitionStat.goals,
      assists: playerCompetitionStat.assists,
      points: playerCompetitionStat.points,
      penaltyMinutes: playerCompetitionStat.penaltyMinutes,
      goalieMatches: goalieCompetitionStat.matches,
      shotsAgainst: goalieCompetitionStat.shotsAgainst,
      goalsAgainst: goalieCompetitionStat.goalsAgainst,
      savePercentage: goalieCompetitionStat.savePercentage,
    })
    .from(rosterEntry)
    .innerJoin(player, eq(player.id, rosterEntry.playerId))
    .leftJoin(
      playerCompetitionStat,
      and(
        eq(playerCompetitionStat.seasonId, rosterEntry.seasonId),
        eq(playerCompetitionStat.teamSeasonId, rosterEntry.teamSeasonId),
        eq(playerCompetitionStat.playerId, rosterEntry.playerId)
      )
    )
    .leftJoin(
      goalieCompetitionStat,
      and(
        eq(goalieCompetitionStat.seasonId, rosterEntry.seasonId),
        eq(goalieCompetitionStat.teamSeasonId, rosterEntry.teamSeasonId),
        eq(goalieCompetitionStat.playerId, rosterEntry.playerId)
      )
    )
    .where(
      and(
        eq(rosterEntry.seasonId, record.seasonId),
        eq(rosterEntry.teamSeasonId, record.teamSeasonId)
      )
    )
    .orderBy(desc(playerCompetitionStat.points), asc(player.name))

  const games = await db
    .select({
      ...gameFields,
      homeTeamSeasonId: game.homeTeamSeasonId,
    })
    .from(game)
    .innerJoin(homeTeam, eq(homeTeam.id, game.homeTeamSeasonId))
    .innerJoin(awayTeam, eq(awayTeam.id, game.awayTeamSeasonId))
    .innerJoin(homeClub, eq(homeClub.id, homeTeam.clubId))
    .innerJoin(awayClub, eq(awayClub.id, awayTeam.clubId))
    .where(
      and(
        eq(game.seasonId, record.seasonId),
        or(
          eq(game.homeTeamSeasonId, record.teamSeasonId),
          eq(game.awayTeamSeasonId, record.teamSeasonId)
        )
      )
    )
    .orderBy(asc(game.startsAt))

  return {
    ...record,
    standing: standing ?? null,
    roster: await fillIbisPositions(
      record.source,
      roster,
      record.teamExternalId
    ),
    games,
  }
}

export async function getTeamPreview(
  competitionExternalId: string,
  teamExternalId: string
) {
  const db = getDb()
  const [record] = await db
    .select({
      teamSeasonId: teamSeason.id,
      seasonId: teamSeason.seasonId,
      teamName: teamSeason.name,
      teamExternalId: teamSeason.externalId,
      clubName: club.name,
      competitionExternalId: competition.externalId,
      competitionName: competition.name,
      seasonLabel: season.label,
    })
    .from(teamSeason)
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .innerJoin(season, eq(season.id, teamSeason.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .where(
      and(
        eq(competition.externalId, competitionExternalId),
        eq(teamSeason.externalId, teamExternalId)
      )
    )
    .orderBy(desc(season.label))
    .limit(1)

  if (!record) return null

  const [standing] = await db
    .select({
      position: teamSeasonStat.position,
      points: teamSeasonStat.points,
      played: teamSeasonStat.played,
    })
    .from(teamSeasonStat)
    .where(
      and(
        eq(teamSeasonStat.seasonId, record.seasonId),
        eq(teamSeasonStat.teamSeasonId, record.teamSeasonId)
      )
    )
    .limit(1)

  const games = await db
    .select({
      externalId: game.externalId,
      startsAt: game.startsAt,
      status: game.status,
      homeScore: game.homeScore,
      awayScore: game.awayScore,
      venue: game.venue,
      homeTeamSeasonId: game.homeTeamSeasonId,
      homeName: homeClub.name,
      awayName: awayClub.name,
      homeTeamExternalId: homeTeam.externalId,
      awayTeamExternalId: awayTeam.externalId,
    })
    .from(game)
    .innerJoin(homeTeam, eq(homeTeam.id, game.homeTeamSeasonId))
    .innerJoin(awayTeam, eq(awayTeam.id, game.awayTeamSeasonId))
    .innerJoin(homeClub, eq(homeClub.id, homeTeam.clubId))
    .innerJoin(awayClub, eq(awayClub.id, awayTeam.clubId))
    .where(
      and(
        eq(game.seasonId, record.seasonId),
        or(
          eq(game.homeTeamSeasonId, record.teamSeasonId),
          eq(game.awayTeamSeasonId, record.teamSeasonId)
        ),
        inArray(game.status, ["finished", "scheduled"])
      )
    )
    .orderBy(asc(game.startsAt))

  return { ...record, standing: standing ?? null, games }
}

export type PlayerSeasonRank = {
  seasonLabel: string
  competitionExternalId: string
  role: "skater" | "goalie"
  rank: number
  peers: number
}

type PlayerSeasonRankRow = {
  seasonLabel: string
  competitionExternalId: string
  rank: number
  peers: number
}

async function getPlayerSeasonRanks(
  playerId: string,
  rows: Array<{ seasonId: string; competitionId: string }>
): Promise<PlayerSeasonRank[]> {
  const pairs = [
    ...new Map(
      rows.map(
        (row) =>
          [
            `${row.seasonId}|${row.competitionId}`,
            { seasonId: row.seasonId, competitionId: row.competitionId },
          ] as const
      )
    ).values(),
  ]
  if (pairs.length === 0) return []
  const filter = sql.join(
    pairs.map(
      ({ seasonId, competitionId }) =>
        sql`(${seasonId}::uuid, ${competitionId}::uuid)`
    ),
    sql`, `
  )
  const db = getDb()
  const [skaterResult, goalieResult] = await Promise.all([
    db.execute<PlayerSeasonRankRow>(sql`
      with aggregated as (
        select
          pcs.player_id,
          pcs.season_id,
          s.competition_id,
          s.label as season_label,
          c.external_id as competition_external_id,
          sum(pcs.matches) as matches,
          sum(pcs.goals) as goals,
          sum(pcs.points) as points
        from player_competition_stat pcs
        inner join season s on s.id = pcs.season_id
        inner join competition c on c.id = s.competition_id
        where (pcs.season_id, s.competition_id) in (${filter})
        group by
          pcs.player_id,
          pcs.season_id,
          s.competition_id,
          s.label,
          c.external_id
        having sum(pcs.matches) >= 5
      ),
      ranked as (
        select
          aggregated.player_id,
          aggregated.season_label,
          aggregated.competition_external_id,
          rank() over (
            partition by aggregated.season_id, aggregated.competition_id
            order by
              aggregated.points desc,
              aggregated.goals desc,
              aggregated.matches asc
          ) as ranking,
          count(*) over (
            partition by aggregated.season_id, aggregated.competition_id
          ) as peers
        from aggregated
      )
      select
        ranked.season_label as "seasonLabel",
        ranked.competition_external_id as "competitionExternalId",
        ranked.ranking::int as "rank",
        ranked.peers::int as "peers"
      from ranked
      where ranked.player_id = ${playerId}
    `),
    db.execute<PlayerSeasonRankRow>(sql`
      with aggregated as (
        select
          gcs.player_id,
          gcs.season_id,
          s.competition_id,
          s.label as season_label,
          c.external_id as competition_external_id,
          sum(gcs.matches) as matches,
          sum(coalesce(gcs.shots_against, 0)) as shots_against,
          sum(coalesce(gcs.goals_against, 0)) as goals_against
        from goalie_competition_stat gcs
        inner join season s on s.id = gcs.season_id
        inner join competition c on c.id = s.competition_id
        where (gcs.season_id, s.competition_id) in (${filter})
        group by
          gcs.player_id,
          gcs.season_id,
          s.competition_id,
          s.label,
          c.external_id
        having
          sum(gcs.matches) >= 3
          and sum(coalesce(gcs.shots_against, 0)) > 0
      ),
      ranked as (
        select
          aggregated.player_id,
          aggregated.season_label,
          aggregated.competition_external_id,
          rank() over (
            partition by aggregated.season_id, aggregated.competition_id
            order by
              (aggregated.shots_against - aggregated.goals_against)::numeric
                / aggregated.shots_against desc,
              aggregated.matches desc
          ) as ranking,
          count(*) over (
            partition by aggregated.season_id, aggregated.competition_id
          ) as peers
        from aggregated
      )
      select
        ranked.season_label as "seasonLabel",
        ranked.competition_external_id as "competitionExternalId",
        ranked.ranking::int as "rank",
        ranked.peers::int as "peers"
      from ranked
      where ranked.player_id = ${playerId}
    `),
  ])
  return [
    ...skaterResult.rows.map((row) => ({
      ...row,
      role: "skater" as const,
    })),
    ...goalieResult.rows.map((row) => ({
      ...row,
      role: "goalie" as const,
    })),
  ]
}

export async function getPlayer(externalId: string) {
  const db = getDb()
  const [person] = await db
    .select({
      id: player.id,
      externalId: player.externalId,
      source: player.source,
      name: player.name,
      imageUrl: player.imageUrl,
      position: player.position,
      birthDate: player.birthDate,
    })
    .from(player)
    .where(eq(player.externalId, externalId))
    .limit(1)

  if (!person) return null

  const rows = await db
    .select({
      competitionName: competition.name,
      competitionExternalId: competition.externalId,
      countryId: country.id,
      countryName: country.name,
      categoryName: competition.categoryName,
      seasonLabel: season.label,
      seasonId: season.id,
      competitionId: competition.id,
      clubName: club.name,
      teamExternalId: teamSeason.externalId,
      teamName: teamSeason.name,
      matches: playerCompetitionStat.matches,
      goals: playerCompetitionStat.goals,
      assists: playerCompetitionStat.assists,
      points: playerCompetitionStat.points,
      penaltyMinutes: playerCompetitionStat.penaltyMinutes,
      plusMinus: playerCompetitionStat.plusMinus,
      shots: playerCompetitionStat.shots,
      goalieMatches: goalieCompetitionStat.matches,
      shotsAgainst: goalieCompetitionStat.shotsAgainst,
      goalsAgainst: goalieCompetitionStat.goalsAgainst,
      savePercentage: goalieCompetitionStat.savePercentage,
    })
    .from(player)
    .innerJoin(rosterEntry, eq(rosterEntry.playerId, player.id))
    .innerJoin(teamSeason, eq(teamSeason.id, rosterEntry.teamSeasonId))
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .innerJoin(season, eq(season.id, rosterEntry.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .innerJoin(country, eq(country.id, competition.countryId))
    .leftJoin(
      playerCompetitionStat,
      and(
        eq(playerCompetitionStat.playerId, player.id),
        eq(playerCompetitionStat.seasonId, rosterEntry.seasonId),
        eq(playerCompetitionStat.teamSeasonId, rosterEntry.teamSeasonId)
      )
    )
    .leftJoin(
      goalieCompetitionStat,
      and(
        eq(goalieCompetitionStat.playerId, player.id),
        eq(goalieCompetitionStat.seasonId, rosterEntry.seasonId),
        eq(goalieCompetitionStat.teamSeasonId, rosterEntry.teamSeasonId)
      )
    )
    .where(eq(player.id, person.id))
    .orderBy(desc(season.label), asc(competition.name))

  const { birthDate, ...personFields } = person
  const [ranks, profile] = await Promise.all([
    getPlayerSeasonRanks(person.id, rows),
    person.source === "ibis"
      ? getIbisPlayerProfile(person.externalId, person.position)
      : Promise.resolve({
          position: person.position,
          age: ageFromBirthDate(birthDate),
        }),
  ])

  return {
    person: { ...personFields, position: profile.position, age: profile.age },
    rows,
    ranks,
  }
}

export async function listCountries(label: string) {
  const db = getDb()
  return db
    .select({
      id: country.id,
      name: country.name,
      competitions: sql<number>`count(distinct ${competition.id})`.mapWith(
        Number
      ),
    })
    .from(country)
    .innerJoin(competition, eq(competition.countryId, country.id))
    .innerJoin(season, eq(season.competitionId, competition.id))
    .where(eq(season.label, label))
    .groupBy(country.id, country.name)
    .orderBy(asc(country.name))
}

export type StatRow = {
  playerName: string
  playerExternalId: string
  position: string | null
  clubName: string
  competitionName: string
  competitionExternalId: string
  teamExternalId: string
  countryId: string
  countryName: string
  matches: number
  goals: number
  assists: number
  points: number
  penaltyMinutes: number
}

export async function getStatistics({
  countryId,
  competitionExternalId,
  metric = "points",
  seasonLabel,
  limit = 50,
}: {
  countryId?: string
  competitionExternalId?: string
  metric?: "goals" | "assists" | "points" | "penalties"
  seasonLabel?: string
  limit?: number
} = {}): Promise<StatRow[]> {
  const db = getDb()
  const column = {
    goals: playerCompetitionStat.goals,
    assists: playerCompetitionStat.assists,
    points: playerCompetitionStat.points,
    penalties: playerCompetitionStat.penaltyMinutes,
  }[metric]
  const rows = await db
    .select({
      playerName: player.name,
      playerExternalId: player.externalId,
      position: player.position,
      clubName: club.name,
      competitionName: competition.name,
      competitionExternalId: competition.externalId,
      teamExternalId: teamSeason.externalId,
      countryId: country.id,
      countryName: country.name,
      matches: playerCompetitionStat.matches,
      goals: playerCompetitionStat.goals,
      assists: playerCompetitionStat.assists,
      points: playerCompetitionStat.points,
      penaltyMinutes: playerCompetitionStat.penaltyMinutes,
    })
    .from(playerCompetitionStat)
    .innerJoin(player, eq(player.id, playerCompetitionStat.playerId))
    .innerJoin(
      teamSeason,
      eq(teamSeason.id, playerCompetitionStat.teamSeasonId)
    )
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .innerJoin(season, eq(season.id, playerCompetitionStat.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .innerJoin(country, eq(country.id, competition.countryId))
    .where(
      and(
        seasonLabel
          ? eq(season.label, seasonLabel)
          : eq(season.label, sql`(select max(label) from season)`),
        countryId ? eq(country.id, countryId) : undefined,
        competitionExternalId
          ? eq(competition.externalId, competitionExternalId)
          : undefined
      )
    )
    .orderBy(desc(column), asc(playerCompetitionStat.matches))
    .limit(limit)
  return rows
}

export type PlayerIndexRow = {
  playerName: string
  playerExternalId: string
  position: string | null
  clubName: string
  competitionName: string
  competitionExternalId: string
  countryId: string
  countryName: string
}

export async function listPlayers({
  q,
  countryId,
  limit = 60,
  offset = 0,
}: {
  q?: string
  countryId?: string
  limit?: number
  offset?: number
} = {}) {
  const db = getDb()
  const where = and(
    eq(season.label, sql`(select max(label) from season)`),
    countryId ? eq(country.id, countryId) : undefined,
    q
      ? sql`unaccent(lower(${player.name})) like unaccent(lower(${"%" + q + "%"}))`
      : undefined
  )
  const matches = await db
    .selectDistinct({ id: player.id, name: player.name })
    .from(player)
    .innerJoin(
      playerCompetitionStat,
      eq(playerCompetitionStat.playerId, player.id)
    )
    .innerJoin(
      teamSeason,
      eq(teamSeason.id, playerCompetitionStat.teamSeasonId)
    )
    .innerJoin(season, eq(season.id, playerCompetitionStat.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .innerJoin(country, eq(country.id, competition.countryId))
    .where(where)
    .orderBy(asc(player.name))
    .limit(limit)
    .offset(offset)
  if (matches.length === 0) return []
  const rows = await db
    .select({
      playerId: player.id,
      playerName: player.name,
      playerExternalId: player.externalId,
      position: player.position,
      clubName: club.name,
      competitionName: competition.name,
      competitionExternalId: competition.externalId,
      teamExternalId: teamSeason.externalId,
      countryId: country.id,
      countryName: country.name,
    })
    .from(playerCompetitionStat)
    .innerJoin(player, eq(player.id, playerCompetitionStat.playerId))
    .innerJoin(
      teamSeason,
      eq(teamSeason.id, playerCompetitionStat.teamSeasonId)
    )
    .innerJoin(club, eq(club.id, teamSeason.clubId))
    .innerJoin(season, eq(season.id, playerCompetitionStat.seasonId))
    .innerJoin(competition, eq(competition.id, season.competitionId))
    .innerJoin(country, eq(country.id, competition.countryId))
    .where(
      and(
        where,
        inArray(
          player.id,
          matches.map((match) => match.id)
        )
      )
    )
    .orderBy(asc(player.name), desc(playerCompetitionStat.matches))
  const byPlayer = new Map<string, (typeof rows)[number]>()
  for (const row of rows) {
    if (!byPlayer.has(row.playerId)) byPlayer.set(row.playerId, row)
  }
  return matches.flatMap((match) => {
    const row = byPlayer.get(match.id)
    return row ? [row] : []
  })
}
