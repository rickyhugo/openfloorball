export type LiveSource = "se" | "fi" | "ch" | "cz" | "sk" | "lv" | "de"

export const LIVE_SOURCE_COUNTRY: Record<LiveSource, string> = {
  se: "Sverige",
  fi: "Finland",
  ch: "Schweiz",
  cz: "Tjeckien",
  sk: "Slovakien",
  lv: "Lettland",
  de: "Tyskland",
}

export type LiveStatus = "live" | "finished" | "upcoming" | "cancelled"

export type LiveTeam = {
  name: string
  shortName: string
  logoUrl: string | null
  href?: string | null
}

export type LiveEventKind =
  "goal" | "penalty" | "timeout" | "goalie" | "period" | "other"

export type LiveEvent = {
  id: number | string
  kind: LiveEventKind
  label: string
  detail: string | null
  team: "home" | "away" | "neutral"
  period: number
  periodName: string
  time: string
  score: { home: number; away: number } | null
}

export type LiveMatchSummary = {
  id: string
  source: LiveSource
  competition: string
  competitionHref: string | null
  round: string | null
  home: LiveTeam
  away: LiveTeam
  homeScore: number | null
  awayScore: number | null
  startsAt: string
  timeLabel: string
  status: LiveStatus
}

export type LiveMatch = LiveMatchSummary & {
  venue: string | null
  period: number
  periodName: string
  inBreak: boolean
  clock: string
  lastEventAt: string | null
  events: LiveEvent[]
  eventsNote: string | null
}

export type LiveMatches = {
  date: string
  matches: LiveMatchSummary[]
}

const STATUS_RANK: Record<LiveStatus, number> = {
  live: 0,
  upcoming: 1,
  finished: 2,
  cancelled: 3,
}

// Every source feeds one merged list: live first, then upcoming, then the
// most recently finished.
export function compareLiveMatches(a: LiveMatchSummary, b: LiveMatchSummary) {
  if (a.status !== b.status)
    return STATUS_RANK[a.status] - STATUS_RANK[b.status]
  return a.status === "finished"
    ? b.startsAt.localeCompare(a.startsAt)
    : a.startsAt.localeCompare(b.startsAt)
}

export function liveDateKey(
  value: Date | string,
  timeZone = "Europe/Stockholm"
) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(typeof value === "string" ? new Date(value) : value)
}

export function livePeriodName(period: number) {
  if (period === 4) return "Förlängning"
  if (period >= 5) return "Straffar"
  return `Period ${period}`
}

// FloorballConnect game pages embed the same base64 event feed for the Swiss
// and FC sources.
export type FbcEvent = {
  minute: string
  period: number
  team: string | null
  side: "home" | "away" | "break"
  score: string | null
  event_kind: string
  title: string
  assist: string | null
  tag: string | null
}

const FBC_MONTHS: Record<string, number> = {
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

// FBC renders game dates as "Sun 22 Nov" without a year. A European floorball
// season runs Jul-Dec and then Jan-Jun.
export function fbcDateKey(value: string) {
  const match = value.match(/(\d{1,2})\s+([A-Z][a-z]{2})/)
  if (!match) return null
  const month = FBC_MONTHS[match[2]]
  if (month === undefined) return null
  const year = month >= 7 ? 2026 : 2027
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(match[1]).padStart(2, "0")}`
}
