import * as React from "react"
import type { LiveMatch as LiveMatchData, LiveSource } from "@/lib/live-types"
import { MatchTimeline } from "@/components/match-timeline"
import { Badge } from "@/components/ui/badge"

function startTime(match: LiveMatchData) {
  return match.timeLabel || match.startsAt.slice(11, 16)
}

function periodText(match: LiveMatchData) {
  if (match.status === "upcoming") return `Start ${startTime(match)}`
  if (match.status === "finished") return ""
  if (match.status === "cancelled") return "Inställd"
  if (match.inBreak) {
    return `${match.periodName || `Period ${match.period}`} · Paus`
  }
  if (match.period > 0) {
    return `${match.periodName || `Period ${match.period}`} · senast ${match.clock}`
  }
  return "Live"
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

  const live = match.status === "live"

  return (
    <div>
      <div className="relative mt-3 border p-4 pt-6 sm:p-6">
        <div className="absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 bg-background px-2 text-xs whitespace-nowrap">
          {live ? (
            <Badge className="gap-1.5">
              <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
              Live
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              {match.status === "finished"
                ? "Slut"
                : match.status === "cancelled"
                  ? "Inställd"
                  : "Kommande"}
            </Badge>
          )}
          {periodText(match) ? (
            <span className="text-muted-foreground tabular-nums">
              {periodText(match)}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-[1fr_minmax(5rem,auto)_1fr] items-center gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
            {match.home.href ? (
              <a
                href={match.home.href}
                className="min-w-0 truncate font-heading text-base font-semibold hover:underline sm:text-lg"
              >
                {match.home.name}
              </a>
            ) : (
              <p className="min-w-0 truncate font-heading text-base font-semibold sm:text-lg">
                {match.home.name}
              </p>
            )}
            <TeamLogo team={match.home} />
          </div>
          <p className="text-center text-3xl font-semibold whitespace-nowrap tabular-nums sm:text-4xl">
            {match.status === "upcoming" ? "–" : (match.homeScore ?? 0)}–
            {match.status === "upcoming" ? "–" : (match.awayScore ?? 0)}
          </p>
          <div className="flex min-w-0 items-center justify-start gap-2 sm:gap-3">
            <TeamLogo team={match.away} />
            {match.away.href ? (
              <a
                href={match.away.href}
                className="min-w-0 truncate font-heading text-base font-semibold hover:underline sm:text-lg"
              >
                {match.away.name}
              </a>
            ) : (
              <p className="min-w-0 truncate font-heading text-base font-semibold sm:text-lg">
                {match.away.name}
              </p>
            )}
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
