"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Skeleton } from "@/components/ui/skeleton"
import { ArrowRight } from "@phosphor-icons/react"
import { cn } from "@/lib/utils"

const PREVIEW_TTL = 60_000

type PlayerRow = {
  club: string
  competition: string
  competitionExternalId: string
  teamExternalId: string
  matches: number
  goals: number
  assists: number
  points: number
  penaltyMinutes: number
  savePercentage: number | null
}

type PlayerPreview = {
  externalId: string
  name: string
  imageUrl: string | null
  position: string | null
  seasonLabel: string | null
  rows: PlayerRow[]
}

type Outcome = "W" | "D" | "L"

type TeamResult = {
  opponent: string
  home: boolean
  score: string
  outcome: Outcome
  startsAt: string | null
}

type TeamPreview = {
  externalId: string
  competitionExternalId: string
  name: string
  teamName: string
  club: string
  competition: string
  seasonLabel: string
  standing: { position: number; points: number; played: number } | null
  results: TeamResult[]
  nextGame: {
    opponent: string
    home: boolean
    startsAt: string | null
    venue: string | null
  } | null
}

type CacheEntry = { expires: number; promise: Promise<unknown> }
const previewCache = new Map<string, CacheEntry>()

function loadPreview<T>(url: string): Promise<T | null> {
  const now = Date.now()
  const cached = previewCache.get(url)
  if (cached && cached.expires > now) return cached.promise as Promise<T | null>

  const promise = fetch(url, { headers: { accept: "application/json" } })
    .then(async (response) =>
      response.ok ? ((await response.json()) as T) : null
    )
    .catch(() => null)

  previewCache.set(url, { expires: now + PREVIEW_TTL, promise })
  return promise
}

function usePreview<T>(url: string | null, enabled: boolean) {
  const [data, setData] = React.useState<T | null>(null)
  const [status, setStatus] = React.useState<"idle" | "loading" | "ready">(
    "idle"
  )
  const requested = React.useRef(false)

  const load = React.useCallback(() => {
    if (!url || !enabled || requested.current) return
    requested.current = true
    setStatus("loading")
    void loadPreview<T>(url).then((value) => {
      if (value) {
        setData(value)
        setStatus("ready")
      } else {
        setStatus("idle")
      }
    })
  }, [enabled, url])

  return { data, status, load }
}

function useCanHover() {
  const [canHover, setCanHover] = React.useState(false)

  React.useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)")
    const update = () => setCanHover(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  return canHover
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  )
}

function playerIdFromHref(href: string) {
  const match = href.match(/^\/spelare\/([^/?#]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

function teamIdsFromHref(href: string) {
  const match = href.match(/^\/lag\/([^/?#]+)\/([^/?#]+)/)
  if (!match) return null
  return {
    competition: decodeURIComponent(match[1]),
    team: decodeURIComponent(match[2]),
  }
}

function Identity({
  name,
  imageUrl,
}: {
  name: string
  imageUrl?: string | null
}) {
  return (
    <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden border bg-muted text-xs font-semibold text-muted-foreground">
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="size-full object-cover"
          referrerPolicy="no-referrer"
          decoding="async"
        />
      ) : (
        initials(name)
      )}
    </div>
  )
}

function StatCell({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="border px-1.5 py-1">
      <dt className="text-[0.6rem] font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-0.5 text-xs font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function PreviewSkeleton() {
  return (
    <div className="space-y-2" aria-label="Laddar förhandsvisning">
      <div className="flex items-center gap-2.5">
        <Skeleton className="size-9 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      </div>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-2.5 w-24" />
    </div>
  )
}

function PlayerCard({ data }: { data: PlayerPreview }) {
  const lead = data.rows[0]
  const goalie =
    data.position === "Målvakt" ||
    data.rows.some((row) => row.savePercentage !== null)
  const totals = data.rows.reduce(
    (total, row) => ({
      matches: total.matches + row.matches,
      goals: total.goals + row.goals,
      assists: total.assists + row.assists,
      points: total.points + row.points,
      penaltyMinutes: total.penaltyMinutes + row.penaltyMinutes,
    }),
    { matches: 0, goals: 0, assists: 0, points: 0, penaltyMinutes: 0 }
  )
  const savePercentage =
    data.rows.find((row) => row.savePercentage !== null)?.savePercentage ?? null
  const clubs = [...new Set(data.rows.map((row) => row.club))]
  const competitions = [...new Set(data.rows.map((row) => row.competition))]

  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Identity name={data.name} imageUrl={data.imageUrl} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{data.name}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5">
            {data.position ? (
              <Badge
                variant="outline"
                className="h-4 shrink-0 px-1.5 text-[0.6rem]"
              >
                {data.position}
              </Badge>
            ) : null}
            <span className="truncate text-xs text-muted-foreground">
              {clubs[0] ?? ""}
              {clubs.length > 1 ? ` +${clubs.length - 1}` : ""}
            </span>
          </p>
        </div>
      </div>

      {lead ? (
        <>
          <p className="mt-2 truncate text-[0.65rem] text-muted-foreground">
            {data.seasonLabel ? `${data.seasonLabel} · ` : ""}
            {competitions.join(" · ")}
          </p>
          <dl
            className={cn(
              "mt-2 grid gap-1",
              goalie ? "grid-cols-3" : "grid-cols-5"
            )}
          >
            <StatCell label="M" value={totals.matches} />
            {goalie ? (
              <>
                <StatCell
                  label="R%"
                  value={
                    savePercentage !== null ? savePercentage.toFixed(2) : "-"
                  }
                />
                <StatCell label="P" value={totals.points} />
              </>
            ) : (
              <>
                <StatCell label="Mål" value={totals.goals} />
                <StatCell label="Ass" value={totals.assists} />
                <StatCell label="P" value={totals.points} />
                <StatCell label="Utv" value={totals.penaltyMinutes} />
              </>
            )}
          </dl>
        </>
      ) : (
        <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
          Ingen statistik för säsongen.
        </p>
      )}
      <a
        href={`/spelare/${data.externalId}`}
        className="mt-2 flex items-center gap-1 border-t pt-2 text-[0.65rem] text-muted-foreground transition-colors hover:text-foreground"
      >
        Öppna spelarprofil
        <ArrowRight size={10} aria-hidden="true" />
      </a>
    </div>
  )
}

const OUTCOME_CLASS: Record<Outcome, string> = {
  W: "bg-foreground text-background",
  D: "bg-muted text-foreground",
  L: "border bg-background text-muted-foreground",
}

const OUTCOME_LABEL: Record<Outcome, string> = {
  W: "Vinst",
  D: "Oavgjort",
  L: "Förlust",
}

const dateTimeFormat = new Intl.DateTimeFormat("sv-SE", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Stockholm",
})

function formatStartsAt(value: string | null) {
  if (!value) return "Tid ej satt"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? "Tid ej satt"
    : dateTimeFormat.format(date)
}

function TeamCard({ data }: { data: TeamPreview }) {
  const results = [...data.results].reverse()

  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Identity name={data.name} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{data.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {data.competition} · {data.seasonLabel}
          </p>
        </div>
      </div>

      {data.standing ? (
        <dl className="mt-2 grid grid-cols-3 gap-1">
          <StatCell label="#" value={data.standing.position} />
          <StatCell label="P" value={data.standing.points} />
          <StatCell label="M" value={data.standing.played} />
        </dl>
      ) : (
        <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
          Ingen tabellplacering.
        </p>
      )}

      <div className="mt-2 border-t pt-2">
        <p className="text-[0.6rem] font-medium tracking-wider text-muted-foreground uppercase">
          Senaste 5
        </p>
        {results.length > 0 ? (
          <ul className="mt-1 flex gap-1">
            {results.map((result, index) => (
              <li
                key={`${result.startsAt ?? "game"}-${index}`}
                title={`${result.opponent} ${result.score} (${result.home ? "hemma" : "borta"})`}
                aria-label={`${OUTCOME_LABEL[result.outcome]} mot ${result.opponent} ${result.score}`}
                className={cn(
                  "flex size-4 items-center justify-center text-[0.6rem] font-semibold",
                  OUTCOME_CLASS[result.outcome]
                )}
              >
                {result.outcome}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            Inga spelade matcher.
          </p>
        )}
      </div>

      <div className="mt-2 border-t pt-2">
        <p className="text-[0.6rem] font-medium tracking-wider text-muted-foreground uppercase">
          Nästa match
        </p>
        {data.nextGame ? (
          <>
            <p className="mt-1 flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-xs font-medium">
                {data.nextGame.home ? "Hemma mot" : "Borta mot"}{" "}
                {data.nextGame.opponent}
              </span>
              <span className="shrink-0 text-[0.65rem] text-muted-foreground tabular-nums">
                {formatStartsAt(data.nextGame.startsAt)}
              </span>
            </p>
            {data.nextGame.venue ? (
              <p className="mt-0.5 truncate text-[0.65rem] text-muted-foreground">
                {data.nextGame.venue}
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            Ingen kommande match.
          </p>
        )}
      </div>
      <a
        href={`/lag/${data.competitionExternalId}/${data.externalId}`}
        className="mt-2 flex items-center gap-1 border-t pt-2 text-[0.65rem] text-muted-foreground transition-colors hover:text-foreground"
      >
        Öppna lagprofil
        <ArrowRight size={10} aria-hidden="true" />
      </a>
    </div>
  )
}

type PlayerPreviewLinkProps = Omit<
  React.ComponentPropsWithoutRef<"a">,
  "href"
> & {
  href: string
  externalId?: string
}

export function PlayerPreviewLink({
  href,
  externalId,
  children,
  ...anchorProps
}: PlayerPreviewLinkProps) {
  const canHover = useCanHover()
  const id = externalId ?? playerIdFromHref(href)
  const url = id ? `/api/preview/player/${encodeURIComponent(id)}` : null
  const preview = usePreview<PlayerPreview>(url, canHover)
  const [open, setOpen] = React.useState(false)
  const anchorRef = React.useRef<HTMLAnchorElement>(null)

  React.useEffect(() => {
    if (canHover) anchorRef.current?.setAttribute("data-preview-hydrated", "")
  }, [canHover])

  const anchor = (
    <a
      href={href}
      data-preview-player={id ?? undefined}
      ref={anchorRef}
      {...anchorProps}
    >
      {children}
    </a>
  )

  if (!canHover || !url) return anchor

  return (
    <HoverCard
      open={canHover && open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) preview.load()
      }}
      openDelay={150}
      closeDelay={120}
    >
      <HoverCardTrigger asChild>{anchor}</HoverCardTrigger>
      {preview.status !== "idle" || preview.data ? (
        <HoverCardContent
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="w-72 p-3"
        >
          {preview.data ? (
            <PlayerCard data={preview.data} />
          ) : (
            <PreviewSkeleton />
          )}
        </HoverCardContent>
      ) : null}
    </HoverCard>
  )
}

type TeamPreviewLinkProps = Omit<
  React.ComponentPropsWithoutRef<"a">,
  "href"
> & {
  href: string
  competition?: string
  team?: string
}

export function TeamPreviewLink({
  href,
  competition,
  team,
  children,
  ...anchorProps
}: TeamPreviewLinkProps) {
  const canHover = useCanHover()
  const ids = teamIdsFromHref(href)
  const competitionId = competition ?? ids?.competition
  const teamId = team ?? ids?.team
  const url =
    competitionId && teamId
      ? `/api/preview/team/${encodeURIComponent(competitionId)}/${encodeURIComponent(teamId)}`
      : null
  const preview = usePreview<TeamPreview>(url, canHover)
  const [open, setOpen] = React.useState(false)
  const anchorRef = React.useRef<HTMLAnchorElement>(null)

  React.useEffect(() => {
    if (canHover) anchorRef.current?.setAttribute("data-preview-hydrated", "")
  }, [canHover])

  const anchor = (
    <a
      href={href}
      data-preview-team={
        competitionId && teamId ? `${competitionId}/${teamId}` : undefined
      }
      ref={anchorRef}
      {...anchorProps}
    >
      {children}
    </a>
  )

  if (!canHover || !url) return anchor

  return (
    <HoverCard
      open={canHover && open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) preview.load()
      }}
      openDelay={150}
      closeDelay={120}
    >
      <HoverCardTrigger asChild>{anchor}</HoverCardTrigger>
      {preview.status !== "idle" || preview.data ? (
        <HoverCardContent
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="w-72 p-3"
        >
          {preview.data ? (
            <TeamCard data={preview.data} />
          ) : (
            <PreviewSkeleton />
          )}
        </HoverCardContent>
      ) : null}
    </HoverCard>
  )
}
