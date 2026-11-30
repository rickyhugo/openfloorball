import * as React from "react"
import { Broadcast, ChartBar, House, Rows, Users } from "@phosphor-icons/react"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
type SearchHit = {
  kind: string
  title: string
  subtitle: string | null
  url: string
}

const SEARCH_KIND_LABELS: Record<string, string> = {
  competition: "Serier",
  team: "Lag",
  game: "Matcher",
  player: "Spelare",
}

const KIND_ORDER = ["competition", "team", "game", "player"] as const

const QUICK_LINKS: Array<{
  label: string
  href: string
  icon: React.ElementType
}> = [
  { label: "Start", href: "/", icon: House },
  { label: "Live", href: "/live", icon: Broadcast },
  { label: "Alla serier", href: "/serier", icon: Rows },
  { label: "Statistik", href: "/statistik", icon: ChartBar },
  { label: "Spelare", href: "/spelare", icon: Users },
]

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [query, setQuery] = React.useState("")
  const [hits, setHits] = React.useState<SearchHit[]>([])
  const [loading, setLoading] = React.useState(false)
  const term = query.trim()

  React.useEffect(() => {
    if (!open || term.length < 2) return
    let controller: AbortController | null = null
    const timer = window.setTimeout(async () => {
      controller = new AbortController()
      setLoading(true)
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(term)}`,
          { signal: controller.signal }
        )
        if (!response.ok) return
        const data = (await response.json()) as { hits?: SearchHit[] }
        setHits(data.hits ?? [])
      } catch (error) {
        if ((error as Error).name !== "AbortError") console.error(error)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 120)
    return () => {
      window.clearTimeout(timer)
      controller?.abort()
    }
  }, [open, term])

  function handleOpenChange(next: boolean) {
    if (!next) {
      setQuery("")
      setHits([])
      setLoading(false)
    }
    onOpenChange(next)
  }

  function go(href: string) {
    handleOpenChange(false)
    window.location.assign(href)
  }

  function onChange(value: string) {
    setQuery(value)
    if (value.trim().length < 2) {
      setHits([])
      setLoading(false)
    }
  }

  const groups = KIND_ORDER.map((kind) => ({
    kind,
    label: SEARCH_KIND_LABELS[kind] ?? kind,
    items: hits.filter((hit) => hit.kind === kind),
  })).filter((group) => group.items.length > 0)

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Sök"
      description="Sök efter serier, lag, matcher och spelare."
      className="top-1/2 -translate-y-1/2 sm:max-w-lg"
    >
      <Command shouldFilter={false} loop label="Sök">
        <CommandInput
          autoFocus
          value={query}
          onValueChange={onChange}
          placeholder="Sök serier, lag, matcher, spelare…"
          aria-label="Sök serier, lag, matcher och spelare"
          autoComplete="off"
          spellCheck={false}
        />
        <CommandList aria-label="Sökresultat">
          {term.length < 2 ? (
            <CommandGroup heading="Snabblänkar">
              {QUICK_LINKS.map(({ label, href, icon: Icon }) => (
                <CommandItem
                  key={href}
                  value={`sida:${label}`}
                  onSelect={() => go(href)}
                >
                  <Icon className="text-muted-foreground" />
                  <span>{label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : groups.length > 0 ? (
            groups.map((group) => (
              <CommandGroup key={group.kind} heading={group.label}>
                {group.items.map((hit) => (
                  <CommandItem
                    key={`${hit.kind}:${hit.url}`}
                    value={`${hit.kind}:${hit.url}`}
                    onSelect={() => go(hit.url)}
                    className="items-start"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate">{hit.title}</span>
                      {hit.subtitle ? (
                        <span className="truncate text-[0.7rem] text-muted-foreground">
                          {hit.subtitle}
                        </span>
                      ) : null}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))
          ) : (
            <CommandEmpty>{loading ? "Söker…" : "Inga träffar."}</CommandEmpty>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
