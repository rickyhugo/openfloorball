import * as React from "react"
import type { LiveMatch as LiveMatchData, LiveSource } from "@/lib/live-types"
import { MatchTimeline } from "@/components/match-timeline"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const STATUS_LABELS: Record<
  Exclude<LiveMatchData["status"], "live">,
  string
> = {
  finished: "Slut",
  cancelled: "Inställd",
  upcoming: "Kommande",
}

function periodText(match: LiveMatchData) {
  if (match.status === "upcoming")
    return `Start ${match.timeLabel || match.startsAt.slice(11, 16)}`
  if (match.status === "finished") return ""
  if (match.status === "cancelled") return "Inställd"
  const period = match.periodName || `Period ${match.period}`
  if (match.inBreak) return `${period} · Paus`
  if (match.period > 0) return `${period} · senast ${match.clock}`
  return "Live"
}

function TeamName({ team }: { team: LiveMatchData["home"] }) {
  const className =
    "min-w-0 truncate font-heading text-base font-semibold sm:text-lg"
  return team.href ? (
    <a href={team.href} className={cn(className, "hover:underline")}>
      {team.name}
    </a>
  ) : (
    <p className={className}>{team.name}</p>
  )
}

function TeamLogo({ team }: { team: LiveMatchData["home"] }) {
  return team.logoUrl ? (
    <img
      src={team.logoUrl}
      alt=""
      width="48"
      height="48"
      loading="lazy"
      referrerPolicy="no-referrer"
      className="size-9 shrink-0 object-contain sm:size-12"
    />
  ) : (
    <div className="size-10 shrink-0 rounded-full bg-muted sm:size-12" />
  )
}

export function LiveMatch({
  initial,
  matchId,
  source,
}: {
  initial: LiveMatchData
  matchId: string
  source: LiveSource
}) {
  const [match, setMatch] = React.useState(initial)
  const [error, setError] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    async function update() {
      try {
        const response = await fetch(`/api/live/${source}/${matchId}`, {
          cache: "no-store",
        })
        if (!response.ok) throw new Error("live match")
        const next = (await response.json()) as LiveMatchData
        if (!cancelled) {
          setMatch(next)
          setError(false)
        }
      } catch {
        if (!cancelled) setError(true)
      }
    }
    const timer = setInterval(update, 5_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [matchId, source])

  const period = periodText(match)
  const score =
    match.status === "upcoming"
      ? "–––"
      : `${match.homeScore ?? 0}–${match.awayScore ?? 0}`

  return (
    <div>
      <div className="relative mt-3 border p-4 pt-6 sm:p-6">
        <div className="absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 bg-background px-2 text-xs whitespace-nowrap">
          {match.status === "live" ? (
            <Badge className="gap-1.5">
              <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
              Live
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              {STATUS_LABELS[match.status]}
            </Badge>
          )}
          {period ? (
            <span className="text-muted-foreground tabular-nums">{period}</span>
          ) : null}
        </div>
        <div className="grid grid-cols-[1fr_minmax(5rem,auto)_1fr] items-center gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
            <TeamName team={match.home} />
            <TeamLogo team={match.home} />
          </div>
          <p className="text-center text-3xl font-semibold whitespace-nowrap tabular-nums sm:text-4xl">
            {score}
          </p>
          <div className="flex min-w-0 items-center justify-start gap-2 sm:gap-3">
            <TeamLogo team={match.away} />
            <TeamName team={match.away} />
          </div>
        </div>
      </div>

      <MatchTimeline match={match} />
      {error ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Uppdateringen misslyckades.
        </p>
      ) : null}
    </div>
  )
}
