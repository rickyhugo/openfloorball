import * as React from "react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import type { PlayerSeasonRank } from "@/lib/db/queries"

type PlayerRow = {
  competitionName: string
  competitionExternalId: string
  categoryName: string | null
  seasonLabel: string
  clubName: string
  teamExternalId: string
  teamName: string
  matches: number | null
  goals: number | null
  assists: number | null
  points: number | null
  penaltyMinutes: number | null
  plusMinus: number | null
  shots: number | null
  goalieMatches: number | null
  shotsAgainst: number | null
  goalsAgainst: number | null
  savePercentage: number | null
}

type Person = {
  name: string
  imageUrl: string | null
  position: string | null
  age: number | null
}

const ALL = "all"

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function leagueKey(row: PlayerRow) {
  const base =
    row.categoryName && /ssl|allsvenskan/i.test(row.categoryName)
      ? row.categoryName
      : row.competitionName
  return normalize(base)
    .split(" ")
    .map((word) =>
      word === "herrar"
        ? "herr"
        : word === "damer"
          ? "dam"
          : word === "division"
            ? "div"
            : word
    )
    .join(" ")
}

function sum(values: Array<number | null>) {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0)
}

type StatValues = {
  matches: number
  goals: number
  assists: number
  points: number
  penaltyMinutes: number
  plusMinus: number
  shots: number
  goalieMatches: number
  shotsAgainst: number
  goalsAgainst: number
}

type TeamInfo = {
  name: string
  teamExternalId: string
  competitionExternalId: string
}

type StatGroup = StatValues & {
  key: string
  seasonLabel: string
  leagueLabel: string
  leagueExternalId: string
  teams: Map<string, TeamInfo>
  competitionExternalIds: Set<string>
  rank: PlayerSeasonRank | null
}

const EMPTY_STATS: StatValues = {
  matches: 0,
  goals: 0,
  assists: 0,
  points: 0,
  penaltyMinutes: 0,
  plusMinus: 0,
  shots: 0,
  goalieMatches: 0,
  shotsAgainst: 0,
  goalsAgainst: 0,
}

function savePercentage(
  goalie: Pick<StatValues, "shotsAgainst" | "goalsAgainst">
) {
  if (!goalie.shotsAgainst) return null
  return (
    ((goalie.shotsAgainst - goalie.goalsAgainst) / goalie.shotsAgainst) * 100
  )
}

function topPercent(rank: number, peers: number) {
  return Math.max(1, Math.round((rank / peers) * 100))
}

function rankLabel(rank: PlayerSeasonRank) {
  const percentile =
    rank.peers >= 10 ? ` · topp ${topPercent(rank.rank, rank.peers)} %` : ""
  return `#${rank.rank} av ${rank.peers}${percentile}`
}

// Goalie rows also fill "matches", and skaters can have a single goalie cameo.
function detectGoalie(position: string | null, rows: PlayerRow[]) {
  if (!rows.some((row) => row.goalieMatches !== null)) return false
  if (position === "Målvakt") return true
  const goalieMatches = sum(rows.map((row) => row.goalieMatches))
  const matches = sum(rows.map((row) => row.matches))
  if (goalieMatches === 0) return matches === 0
  const goals = sum(rows.map((row) => row.goals))
  if (goals > 0) return false
  return goalieMatches * 2 >= matches
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
}) {
  return (
    <label className="flex w-full flex-col gap-1 text-xs text-muted-foreground sm:w-64">
      <span className="font-medium tracking-wider uppercase">{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-label={label}
          className="h-9 w-full rounded-none border bg-background px-3 text-sm"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="rounded-none">
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              className="text-sm"
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}

function StatGrid({
  items,
  columns = 5,
}: {
  items: Array<{ label: string; value: string }>
  columns?: 4 | 5
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-2",
        columns === 4 ? "sm:grid-cols-4" : "sm:grid-cols-5"
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="border px-4 py-3">
          <dt className="text-[0.65rem] font-medium tracking-wider text-muted-foreground uppercase">
            {item.label}
          </dt>
          <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

type BarItem = {
  label: string
  value: number
  display: string
}

function SeasonBars({ items, max }: { items: BarItem[]; max: number }) {
  return (
    <ul className="mt-3 space-y-2">
      {items.map((item) => {
        const width =
          max > 0
            ? Math.max((item.value / max) * 100, item.value > 0 ? 1 : 0)
            : 0
        return (
          <li
            key={item.label}
            className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-3"
          >
            <span className="text-xs text-muted-foreground tabular-nums">
              {item.label}
            </span>
            <span className="h-2.5 bg-muted" aria-hidden="true">
              <span
                className="block h-full bg-foreground"
                style={{ width: `${width}%` }}
              />
            </span>
            <span className="text-right text-xs font-semibold tabular-nums">
              {item.display}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function CareerGrid({
  items,
}: {
  items: Array<{ label: string; value: string }>
}) {
  return (
    <dl
      className={cn(
        "mt-3 grid grid-cols-3 gap-2",
        items.length === 6 ? "sm:grid-cols-6" : "sm:grid-cols-5"
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="border px-3 py-2">
          <dt className="text-[0.65rem] font-medium tracking-wider text-muted-foreground uppercase">
            {item.label}
          </dt>
          <dd className="mt-0.5 font-heading text-lg font-semibold tabular-nums">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

type CompetitionSummary = {
  key: string
  competitionName: string
  competitionExternalId: string
  clubName: string
  teamExternalId: string
  matches: number
  goals: number
  points: number
  goalieMatches: number
  shotsAgainst: number
  goalsAgainst: number
  hasSkater: boolean
  hasGoalie: boolean
}

function competitionStats(summary: CompetitionSummary, goalie: boolean) {
  if (goalie) {
    if (!summary.hasGoalie) return "M - · Skott - · IM - · R% -"
    const percentage = savePercentage({
      shotsAgainst: summary.shotsAgainst,
      goalsAgainst: summary.goalsAgainst,
    })
    return `M ${summary.goalieMatches} · Skott ${summary.shotsAgainst} · IM ${summary.goalsAgainst} · R% ${percentage != null ? percentage.toFixed(2) : "-"}`
  }
  if (!summary.hasSkater) return "M - · Mål - · P -"
  return `M ${summary.matches} · Mål ${summary.goals} · P ${summary.points}`
}

type Column = {
  label: string
  value: (row: StatValues) => React.ReactNode
  hidden?: boolean
  strong?: boolean
}

function statHeadClass(column: Column) {
  return cn("text-right", column.hidden && "hidden sm:table-cell")
}

function statCellClass(column: Column, strong = column.strong) {
  return cn(
    "text-right tabular-nums",
    column.hidden && "hidden sm:table-cell",
    strong && "font-semibold"
  )
}

function BreakdownTable({
  groups,
  goalie = false,
  showPlusMinus = false,
  showShots = false,
}: {
  groups: StatGroup[]
  goalie?: boolean
  showPlusMinus?: boolean
  showShots?: boolean
}) {
  if (groups.length === 0) return null
  const totals: StatValues = {
    matches: sum(groups.map((group) => group.matches)),
    goals: sum(groups.map((group) => group.goals)),
    assists: sum(groups.map((group) => group.assists)),
    points: sum(groups.map((group) => group.points)),
    penaltyMinutes: sum(groups.map((group) => group.penaltyMinutes)),
    plusMinus: sum(groups.map((group) => group.plusMinus)),
    shots: sum(groups.map((group) => group.shots)),
    goalieMatches: sum(groups.map((group) => group.goalieMatches)),
    shotsAgainst: sum(groups.map((group) => group.shotsAgainst)),
    goalsAgainst: sum(groups.map((group) => group.goalsAgainst)),
  }
  const columns: Column[] = [
    { label: "M", value: (row) => (goalie ? row.goalieMatches : row.matches) },
  ]
  if (goalie) {
    columns.push(
      { label: "Skott", hidden: true, value: (row) => row.shotsAgainst },
      { label: "IM", hidden: true, value: (row) => row.goalsAgainst },
      {
        label: "Räddning %",
        strong: true,
        value: (row) => savePercentage(row)?.toFixed(2) ?? "-",
      }
    )
  } else {
    columns.push(
      { label: "Mål", value: (row) => row.goals },
      { label: "Ass", hidden: true, value: (row) => row.assists },
      { label: "P", strong: true, value: (row) => row.points },
      { label: "Utv", hidden: true, value: (row) => row.penaltyMinutes }
    )
    if (showPlusMinus)
      columns.push({
        label: "+/-",
        hidden: true,
        value: (row) => row.plusMinus,
      })
    if (showShots)
      columns.push({ label: "Skott", hidden: true, value: (row) => row.shots })
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Säsong</TableHead>
            <TableHead>Serie</TableHead>
            <TableHead className="hidden sm:table-cell">Lag</TableHead>
            {columns.map((column) => (
              <TableHead key={column.label} className={statHeadClass(column)}>
                {column.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => (
            <TableRow key={group.key}>
              <TableCell className="whitespace-nowrap tabular-nums">
                {group.seasonLabel}
              </TableCell>
              <TableCell className="max-w-52">
                <a
                  href={`/serie/${group.leagueExternalId}`}
                  title={group.leagueLabel}
                  className="block truncate underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  {group.leagueLabel}
                </a>
                {group.rank ? (
                  <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                    {rankLabel(group.rank)}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="hidden max-w-52 truncate text-muted-foreground sm:table-cell">
                {[...group.teams.values()].map((team, index) => (
                  <React.Fragment
                    key={`${team.competitionExternalId}|${team.teamExternalId}`}
                  >
                    {index > 0 ? ", " : null}
                    <a
                      href={`/lag/${team.competitionExternalId}/${team.teamExternalId}`}
                      className="underline decoration-border underline-offset-4 hover:text-foreground"
                    >
                      {team.name}
                    </a>
                  </React.Fragment>
                ))}
              </TableCell>
              {columns.map((column) => (
                <TableCell key={column.label} className={statCellClass(column)}>
                  {column.value(group)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {groups.length > 1 ? (
            <TableRow className="border-t-2">
              <TableCell className="font-semibold">Totalt</TableCell>
              <TableCell />
              <TableCell className="hidden sm:table-cell" />
              {columns.map((column) => (
                <TableCell
                  key={column.label}
                  className={statCellClass(column, true)}
                >
                  {column.value(totals)}
                </TableCell>
              ))}
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  )
}

export function PlayerProfile({
  person,
  rows,
  ranks,
}: {
  person: Person
  rows: PlayerRow[]
  ranks: PlayerSeasonRank[]
}) {
  const seasons = React.useMemo(
    () => [...new Set(rows.map((row) => row.seasonLabel))].sort().reverse(),
    [rows]
  )
  const latest = rows[0] ?? null
  const latestSeason = latest?.seasonLabel ?? null
  const latestSeasonRows = React.useMemo(
    () =>
      latestSeason
        ? rows.filter((row) => row.seasonLabel === latestSeason)
        : [],
    [latestSeason, rows]
  )
  const [season, setSeason] = React.useState(ALL)
  const [league, setLeague] = React.useState(ALL)

  const allLeagues = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const row of rows) {
      const key = leagueKey(row)
      if (!map.has(key)) map.set(key, row.competitionName)
    }
    return [...map.entries()]
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "sv"))
  }, [rows])

  const seasonLeagues = React.useMemo(
    () =>
      season === ALL
        ? allLeagues
        : allLeagues.filter((league) =>
            rows.some(
              (row) =>
                row.seasonLabel === season && leagueKey(row) === league.key
            )
          ),
    [allLeagues, rows, season]
  )

  const filtered = React.useMemo(
    () =>
      rows.filter(
        (row) =>
          (season === ALL || row.seasonLabel === season) &&
          (league === ALL || leagueKey(row) === league)
      ),
    [league, rows, season]
  )

  const skaterRows = filtered.filter((row) => row.matches !== null)
  const goalieRows = filtered.filter((row) => row.goalieMatches !== null)

  const showPlusMinus = skaterRows.some((row) => row.plusMinus !== null)
  const showShots = skaterRows.some((row) => row.shots !== null)

  const leagueLabels = React.useMemo(
    () => new Map(allLeagues.map((item) => [item.key, item.label])),
    [allLeagues]
  )

  const rankIndex = React.useMemo(
    () =>
      new Map<string, PlayerSeasonRank>(
        ranks.map((rank) => [
          `${rank.role}|${rank.seasonLabel}|${rank.competitionExternalId}`,
          rank,
        ])
      ),
    [ranks]
  )

  function groupsFor(source: PlayerRow[], goalie: boolean) {
    const map = new Map<string, StatGroup>()
    for (const row of source) {
      if (goalie ? row.goalieMatches === null : row.matches === null) continue
      const key = `${row.seasonLabel}|${leagueKey(row)}`
      const group =
        map.get(key) ??
        ({
          ...EMPTY_STATS,
          key,
          seasonLabel: row.seasonLabel,
          leagueLabel: leagueLabels.get(leagueKey(row)) ?? row.competitionName,
          leagueExternalId: row.competitionExternalId,
          teams: new Map<string, TeamInfo>(),
          competitionExternalIds: new Set<string>(),
          rank: null,
        } satisfies StatGroup)
      group.competitionExternalIds.add(row.competitionExternalId)
      group.teams.set(`${row.competitionExternalId}|${row.teamExternalId}`, {
        name: row.teamName,
        teamExternalId: row.teamExternalId,
        competitionExternalId: row.competitionExternalId,
      })
      if (goalie) {
        group.goalieMatches += row.goalieMatches ?? 0
        group.shotsAgainst += row.shotsAgainst ?? 0
        group.goalsAgainst += row.goalsAgainst ?? 0
      } else {
        group.matches += row.matches ?? 0
        group.goals += row.goals ?? 0
        group.assists += row.assists ?? 0
        group.points += row.points ?? 0
        group.penaltyMinutes += row.penaltyMinutes ?? 0
        group.plusMinus += row.plusMinus ?? 0
        group.shots += row.shots ?? 0
      }
      map.set(key, group)
    }
    return [...map.values()]
      .map((group) => {
        if (group.competitionExternalIds.size === 1) {
          const [competitionExternalId] = group.competitionExternalIds
          group.rank =
            rankIndex.get(
              `${goalie ? "goalie" : "skater"}|${group.seasonLabel}|${competitionExternalId}`
            ) ?? null
        }
        return group
      })
      .sort(
        (a, b) =>
          b.seasonLabel.localeCompare(a.seasonLabel) ||
          a.leagueLabel.localeCompare(b.leagueLabel, "sv")
      )
  }

  const skaterGroups = groupsFor(skaterRows, false)
  const goalieGroups = groupsFor(goalieRows, true)

  const hasLeague = (seasonLabel: string, key: string) =>
    rows.some(
      (row) => row.seasonLabel === seasonLabel && leagueKey(row) === key
    )

  function changeSeason(value: string) {
    setSeason(value)
    if (value !== ALL && league !== ALL && !hasLeague(value, league)) {
      setLeague(ALL)
    }
  }

  function changeLeague(value: string) {
    setLeague(value)
    if (value !== ALL && season !== ALL && !hasLeague(season, value)) {
      setSeason(ALL)
    }
  }

  const initials = person.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")

  const currentGoalie = detectGoalie(person.position, latestSeasonRows)
  const currentSkaterRows = latestSeasonRows.filter(
    (row) => row.matches !== null
  )
  const currentGoalieRows = latestSeasonRows.filter(
    (row) => row.goalieMatches !== null
  )

  const mainRole = currentGoalie ? "goalie" : "skater"

  function competitionNameFor(rank: PlayerSeasonRank) {
    return rows.find(
      (row) =>
        row.seasonLabel === rank.seasonLabel &&
        row.competitionExternalId === rank.competitionExternalId
    )?.competitionName
  }

  const latestRanks = ranks.filter(
    (rank) => rank.seasonLabel === latestSeason && rank.role === mainRole
  )
  const latestRank =
    latestRanks.find(
      (rank) => rank.competitionExternalId === latest?.competitionExternalId
    ) ??
    latestRanks.sort((a, b) => b.peers - a.peers)[0] ??
    null
  const latestRankCompetitionName = latestRank
    ? competitionNameFor(latestRank)
    : null

  const bestRank =
    ranks
      .filter((rank) => rank.role === mainRole && rank.peers >= 10)
      .sort((a, b) => a.rank - b.rank || b.peers - a.peers)[0] ?? null
  const bestRankCompetitionName = bestRank ? competitionNameFor(bestRank) : null
  const bestRankIsLatest =
    bestRank != null &&
    latestRank != null &&
    bestRank.seasonLabel === latestRank.seasonLabel &&
    bestRank.competitionExternalId === latestRank.competitionExternalId &&
    bestRank.rank === latestRank.rank &&
    bestRank.peers === latestRank.peers

  const latestCompetitions = React.useMemo(() => {
    const map = new Map<string, CompetitionSummary>()
    for (const row of latestSeasonRows) {
      const key = `${row.competitionExternalId}|${row.teamExternalId}`
      const summary =
        map.get(key) ??
        ({
          key,
          competitionName: row.competitionName,
          competitionExternalId: row.competitionExternalId,
          clubName: row.clubName,
          teamExternalId: row.teamExternalId,
          matches: 0,
          goals: 0,
          points: 0,
          goalieMatches: 0,
          shotsAgainst: 0,
          goalsAgainst: 0,
          hasSkater: false,
          hasGoalie: false,
        } satisfies CompetitionSummary)
      if (row.matches !== null) {
        summary.hasSkater = true
        summary.matches += row.matches
        summary.goals += row.goals ?? 0
        summary.points += row.points ?? 0
      }
      if (row.goalieMatches !== null) {
        summary.hasGoalie = true
        summary.goalieMatches += row.goalieMatches
        summary.shotsAgainst += row.shotsAgainst ?? 0
        summary.goalsAgainst += row.goalsAgainst ?? 0
      }
      map.set(key, summary)
    }
    return [...map.values()]
  }, [latestSeasonRows])

  const currentSkaterTotals = {
    matches: sum(currentSkaterRows.map((row) => row.matches)),
    goals: sum(currentSkaterRows.map((row) => row.goals)),
    assists: sum(currentSkaterRows.map((row) => row.assists)),
    points: sum(currentSkaterRows.map((row) => row.points)),
    penaltyMinutes: sum(currentSkaterRows.map((row) => row.penaltyMinutes)),
  }
  const currentGoalieTotals = {
    matches: sum(currentGoalieRows.map((row) => row.goalieMatches)),
    shotsAgainst: sum(currentGoalieRows.map((row) => row.shotsAgainst)),
    goalsAgainst: sum(currentGoalieRows.map((row) => row.goalsAgainst)),
  }
  const currentSavePercentage = savePercentage(currentGoalieTotals)

  const currentStatItems = currentGoalie
    ? [
        { label: "Matcher", value: String(currentGoalieTotals.matches) },
        { label: "Skott", value: String(currentGoalieTotals.shotsAgainst) },
        { label: "IM", value: String(currentGoalieTotals.goalsAgainst) },
        {
          label: "Räddning %",
          value:
            currentSavePercentage != null
              ? currentSavePercentage.toFixed(2)
              : "-",
        },
      ]
    : [
        { label: "Matcher", value: String(currentSkaterTotals.matches) },
        { label: "Mål", value: String(currentSkaterTotals.goals) },
        { label: "Assist", value: String(currentSkaterTotals.assists) },
        { label: "Poäng", value: String(currentSkaterTotals.points) },
        {
          label: "Utvisning",
          value: String(currentSkaterTotals.penaltyMinutes),
        },
      ]

  const analyticsGoalie = currentGoalie

  const pointsBySeason = new Map<string, number>()
  for (const row of skaterRows) {
    pointsBySeason.set(
      row.seasonLabel,
      (pointsBySeason.get(row.seasonLabel) ?? 0) + (row.points ?? 0)
    )
  }
  const skaterSeasonBars = [...pointsBySeason.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([label, value]) => ({ label, value, display: String(value) }))
  const maxPoints = Math.max(0, ...skaterSeasonBars.map((item) => item.value))

  const goalieBySeason = new Map<
    string,
    { shotsAgainst: number; goalsAgainst: number }
  >()
  for (const row of goalieRows) {
    const entry = goalieBySeason.get(row.seasonLabel) ?? {
      shotsAgainst: 0,
      goalsAgainst: 0,
    }
    entry.shotsAgainst += row.shotsAgainst ?? 0
    entry.goalsAgainst += row.goalsAgainst ?? 0
    goalieBySeason.set(row.seasonLabel, entry)
  }
  const goalieSeasonBars = [...goalieBySeason.entries()]
    .map(([label, value]) => ({ label, value: savePercentage(value) }))
    .filter(
      (item): item is { label: string; value: number } => item.value !== null
    )
    .sort((a, b) => b.label.localeCompare(a.label))
    .map(({ label, value }) => ({
      label,
      value,
      display: value.toFixed(2),
    }))
  const maxSavePercentage = Math.max(
    0,
    ...goalieSeasonBars.map((item) => item.value)
  )

  const careerSkater = {
    matches: sum(rows.map((row) => row.matches)),
    goals: sum(rows.map((row) => row.goals)),
    assists: sum(rows.map((row) => row.assists)),
    points: sum(rows.map((row) => row.points)),
    penaltyMinutes: sum(rows.map((row) => row.penaltyMinutes)),
  }
  const careerGoalie = {
    matches: sum(rows.map((row) => row.goalieMatches)),
    shotsAgainst: sum(rows.map((row) => row.shotsAgainst)),
    goalsAgainst: sum(rows.map((row) => row.goalsAgainst)),
  }
  const careerSavePercentage = savePercentage(careerGoalie)
  const careerItems = analyticsGoalie
    ? [
        { label: "Säsonger", value: String(seasons.length) },
        { label: "Matcher", value: String(careerGoalie.matches) },
        { label: "Skott", value: String(careerGoalie.shotsAgainst) },
        { label: "IM", value: String(careerGoalie.goalsAgainst) },
        {
          label: "Räddning %",
          value:
            careerSavePercentage != null
              ? careerSavePercentage.toFixed(2)
              : "-",
        },
      ]
    : [
        { label: "Säsonger", value: String(seasons.length) },
        { label: "Matcher", value: String(careerSkater.matches) },
        { label: "Mål", value: String(careerSkater.goals) },
        { label: "Assist", value: String(careerSkater.assists) },
        { label: "Poäng", value: String(careerSkater.points) },
        { label: "Utv", value: String(careerSkater.penaltyMinutes) },
      ]

  const analyticsBars = analyticsGoalie ? goalieSeasonBars : skaterSeasonBars
  const analyticsMax = analyticsGoalie ? maxSavePercentage : maxPoints
  const hasHistory = skaterRows.length > 0 || goalieRows.length > 0

  return (
    <div>
      <header className="flex flex-col gap-5 border-b pb-7 sm:flex-row sm:items-center">
        <Avatar className="aspect-[3/4] h-auto w-20 rounded-none after:rounded-none sm:w-24">
          {person.imageUrl ? (
            <AvatarImage
              src={person.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="aspect-[3/4] rounded-none"
            />
          ) : null}
          <AvatarFallback className="rounded-none font-heading text-2xl">
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            {person.name}
          </h1>
          {latest ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {person.position ? (
                <Badge variant="outline">{person.position}</Badge>
              ) : null}
              {person.age !== null ? (
                <>
                  <span>{person.age} år</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <a
                href={`/lag/${latest.competitionExternalId}/${latest.teamExternalId}`}
                className="underline decoration-border underline-offset-4 hover:text-foreground"
              >
                {latest.clubName}
              </a>
              {" · "}
              <a
                href={`/serie/${latest.competitionExternalId}`}
                className="underline decoration-border underline-offset-4 hover:text-foreground"
              >
                {latest.competitionName}
              </a>
              {" · "}
              {latest.seasonLabel}
            </p>
          ) : null}
        </div>
      </header>

      {latest ? (
        <section className="border-b py-7">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className="font-heading text-xl font-semibold">Denna säsong</h2>
            <p className="text-sm text-muted-foreground">
              {latest.seasonLabel} · {latest.competitionName} ·{" "}
              {latest.clubName}
            </p>
          </div>
          {latestRank && latestRankCompetitionName ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Placering: #{latestRank.rank} av {latestRank.peers} i{" "}
              {latestRankCompetitionName}
              {latestRank.peers >= 10
                ? ` · topp ${topPercent(latestRank.rank, latestRank.peers)} %`
                : null}
            </p>
          ) : null}
          {currentGoalie || currentSkaterRows.length > 0 ? (
            <div className="mt-3">
              <StatGrid
                columns={currentGoalie ? 4 : 5}
                items={currentStatItems}
              />
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Ingen statistik för säsongen.
            </p>
          )}
          {latestCompetitions.length > 1 ? (
            <ul className="mt-4 divide-y border-y">
              {latestCompetitions.map((competition) => (
                <li
                  key={competition.key}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm"
                >
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                    <a
                      href={`/serie/${competition.competitionExternalId}`}
                      className="max-w-full truncate underline decoration-border underline-offset-4 hover:text-foreground"
                    >
                      {competition.competitionName}
                    </a>
                    <span className="text-muted-foreground">·</span>
                    <a
                      href={`/lag/${competition.competitionExternalId}/${competition.teamExternalId}`}
                      className="max-w-full truncate underline decoration-border underline-offset-4 hover:text-foreground"
                    >
                      {competition.clubName}
                    </a>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {competitionStats(competition, currentGoalie)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <section className="pt-9">
        <div className="max-w-2xl">
          <h2 className="font-heading text-xl font-semibold">Historik</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Alla säsonger och serier. Filtrera för att följa utvecklingen.
          </p>
          {bestRank && bestRankCompetitionName && !bestRankIsLatest ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Bästa placering: #{bestRank.rank} av {bestRank.peers} i{" "}
              {bestRankCompetitionName} {bestRank.seasonLabel} · topp{" "}
              {topPercent(bestRank.rank, bestRank.peers)} %
            </p>
          ) : null}
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <FilterSelect
            label="Säsong"
            value={season}
            onChange={changeSeason}
            options={[
              { value: ALL, label: "Alla säsonger" },
              ...seasons.map((item) => ({ value: item, label: item })),
            ]}
          />
          <FilterSelect
            label="Serie"
            value={league}
            onChange={changeLeague}
            options={[
              { value: ALL, label: "Alla serier" },
              ...seasonLeagues.map((item) => ({
                value: item.key,
                label: item.label,
              })),
            ]}
          />
        </div>

        {ranks.length > 0 ? (
          <p className="mt-4 max-w-2xl text-xs text-muted-foreground">
            Placeringar bygger på poäng och räknas bland spelare med minst 5
            matcher i samma serie och säsong. Målvakter med minst 3 matcher
            räknas efter räddningsprocent.
          </p>
        ) : null}

        {skaterRows.length > 0 ? (
          <div className="mt-8">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="font-heading text-lg font-semibold">
                Per säsong och serie
              </h3>
              <span className="text-xs text-muted-foreground">
                {skaterGroups.length}
              </span>
            </div>
            <div className="mt-2 border-y">
              <BreakdownTable
                groups={skaterGroups}
                showPlusMinus={showPlusMinus}
                showShots={showShots}
              />
            </div>
          </div>
        ) : null}

        {goalieRows.length > 0 ? (
          <div className="mt-8">
            <h3 className="font-heading text-lg font-semibold">
              Målvakt per säsong
            </h3>
            <div className="mt-2 border-y">
              <BreakdownTable groups={goalieGroups} goalie />
            </div>
          </div>
        ) : null}

        {hasHistory ? (
          <div className="mt-10 border-t pt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-heading text-lg font-semibold">
                {analyticsGoalie ? "Räddning % per säsong" : "Poäng per säsong"}
              </h3>
              <span className="text-xs text-muted-foreground">
                {analyticsBars.length}
              </span>
            </div>
            {analyticsBars.length > 0 ? (
              <SeasonBars items={analyticsBars} max={analyticsMax} />
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Ingen statistik för valet.
              </p>
            )}
            <h3 className="mt-8 font-heading text-lg font-semibold">Karriär</h3>
            <CareerGrid items={careerItems} />
          </div>
        ) : (
          <p className="mt-10 text-sm text-muted-foreground">
            Ingen statistik för valet.
          </p>
        )}
      </section>
    </div>
  )
}
