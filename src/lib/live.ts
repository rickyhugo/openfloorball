import type {
  LiveMatch,
  LiveMatches,
  LiveMatchSummary,
  LiveSource,
} from "./live-types"
import { LIVE_SOURCE_COUNTRY } from "./live-types"
import { compareLiveMatches, liveDateKey } from "./live-shared"
import {
  getLiveMatch as getSwedishMatch,
  getTodayLiveMatches as getSwedishMatches,
} from "./ibis-live"
import { getFinlandLiveMatch, getFinlandLiveMatches } from "./finland-live"
import { getSwissLiveMatch, getSwissLiveMatches } from "./swiss-live"
import { getFcLiveMatch, getFcLiveMatches } from "./fc-live"

const reportedFailures = new Set<LiveSource>()

export async function getLiveMatches(): Promise<LiveMatches> {
  const sources: Array<[LiveSource, () => Promise<LiveMatches>]> = [
    ["se", getSwedishMatches],
    ["fi", getFinlandLiveMatches],
    ["ch", getSwissLiveMatches],
    ["cz", () => getFcLiveMatches("cz")],
    ["sk", () => getFcLiveMatches("sk")],
    ["lv", () => getFcLiveMatches("lv")],
    ["de", () => getFcLiveMatches("de")],
  ]
  const results = await Promise.allSettled(sources.map(([, load]) => load()))
  const matches: LiveMatchSummary[] = []
  results.forEach((result, index) => {
    const [name] = sources[index]
    if (result.status === "fulfilled") {
      matches.push(...result.value.matches)
      reportedFailures.delete(name)
      return
    }
    if (reportedFailures.has(name)) return
    reportedFailures.add(name)
    console.error(`live source failed: ${name}`, result.reason)
  })
  matches.sort(compareLiveMatches)
  return { date: liveDateKey(new Date()), matches }
}

const LIVE_SOURCES = new Set<string>(Object.keys(LIVE_SOURCE_COUNTRY))

export function isLiveSource(value: string): value is LiveSource {
  return LIVE_SOURCES.has(value)
}

export async function getLiveMatch(
  source: LiveSource,
  id: string
): Promise<LiveMatch> {
  if (source === "se") return getSwedishMatch(Number(id))
  if (source === "fi") return getFinlandLiveMatch(id)
  if (source === "ch") return getSwissLiveMatch(id)
  return getFcLiveMatch(source, id)
}
