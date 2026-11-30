import { defineMiddleware } from "astro:middleware"

type Entry = { at: number; body: string; status: number; headers: Headers }

const TTL = 30_000
const MAX = 300
const cache = new Map<string, Entry>()

const CACHEABLE = /^\/($|serier|statistik|spelare|serie\/|land\/|lag\/|om|live)/

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context
  if (request.method !== "GET") return next()
  if (url.pathname.startsWith("/api/")) return next()
  if (!CACHEABLE.test(url.pathname)) return next()

  const key = url.pathname + url.search
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) {
    const headers = new Headers(hit.headers)
    headers.set("x-page-cache", "hit")
    headers.set(
      "cache-control",
      "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    )
    return new Response(hit.body, { status: hit.status, headers })
  }

  const response = await next()
  const type = response.headers.get("content-type") ?? ""
  if (response.status === 200 && type.includes("text/html")) {
    const body = await response.text()
    if (cache.size >= MAX) {
      const oldest = cache.keys().next().value
      if (oldest) cache.delete(oldest)
    }
    const headers = new Headers(response.headers)
    headers.set(
      "cache-control",
      "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    )
    cache.set(key, { at: Date.now(), body, status: 200, headers })
    const fresh = new Headers(headers)
    fresh.set("x-page-cache", "miss")
    return new Response(body, { status: 200, headers: fresh })
  }
  return response
})
