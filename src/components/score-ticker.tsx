import * as React from "react"
import { Badge } from "@/components/ui/badge"
import type { LiveMatches, LiveMatchSummary } from "@/lib/live-types"
import { cn } from "@/lib/utils"

function TickerCard({ match }: { match: LiveMatchSummary }) {
  const live = match.status === "live"
  const started = match.status !== "upcoming"
  const teams = [
    { name: match.home.name, score: match.homeScore },
    { name: match.away.name, score: match.awayScore },
  ]
  return (
    <a
      href={`/live/${match.source}/${match.id}`}
      className="flex w-44 shrink-0 flex-col gap-2 border bg-background p-3 transition-colors hover:bg-muted/50"
    >
      <div className="flex items-center justify-between gap-2 text-[0.65rem] tracking-wide text-muted-foreground uppercase">
        <span className="min-w-0 truncate">{match.competition}</span>
        {live ? (
          <Badge className="h-4 gap-1 px-1.5 text-[0.6rem]">
            <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
            Live
          </Badge>
        ) : match.status === "finished" ? (
          <span className="shrink-0">Slut</span>
        ) : (
          <span className="shrink-0 tabular-nums">
            {match.timeLabel || match.startsAt.slice(11, 16)}
          </span>
        )}
      </div>
      {teams.map((team, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-2 text-sm"
        >
          <span className="min-w-0 truncate">{team.name}</span>
          <span
            className={cn(
              "font-semibold tabular-nums",
              live && "text-emerald-600"
            )}
          >
            {started ? (team.score ?? "-") : "–"}
          </span>
        </div>
      ))}
    </a>
  )
}

function Ticker({ matches }: { matches: LiveMatchSummary[] }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {matches.map((match) => (
        <TickerCard key={`${match.source}-${match.id}`} match={match} />
      ))}
    </div>
  )
}

export function LiveTickerSection() {
  const [matches, setMatches] = React.useState<LiveMatchSummary[] | null>(null)

  React.useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const response = await fetch("/api/live", { cache: "no-store" })
        if (!response.ok) return
        const next = (await response.json()) as LiveMatches
        if (!cancelled) setMatches(next.matches)
      } catch {
        // the next poll retries
      }
    }
    load()
    const timer = setInterval(load, 30_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  if (!matches || matches.length === 0) return null

  return (
    <section id="idag" className="mt-8 scroll-mt-14 md:scroll-mt-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-heading text-2xl font-semibold">Idag</h2>
        <a
          href="/live"
          className="text-xs text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
        >
          Alla live-matcher
        </a>
      </div>
      <div className="mt-4">
        <Ticker matches={matches} />
      </div>
    </section>
  )
}

export function ScoreTicker({ initial }: { initial: LiveMatches }) {
  const [matches, setMatches] = React.useState(initial.matches)

  React.useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const response = await fetch("/api/live", { cache: "no-store" })
        if (!response.ok) return
        const next = (await response.json()) as LiveMatches
        setMatches(next.matches)
      } catch {
        // next poll retries in 30s
      }
    }, 30_000)
    return () => clearInterval(timer)
  }, [])

  if (matches.length === 0) return null
  return <Ticker matches={matches} />
}
