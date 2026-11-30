import * as React from "react"
import {
  Broadcast,
  ChartBar,
  GithubLogo,
  House,
  Monitor,
  Moon,
  Rows,
  Sun,
  Users,
} from "@phosphor-icons/react"
import { cn } from "@/lib/utils"
import { SearchIcon } from "@/components/search-icon"
import { CommandPalette } from "@/components/command-palette"
import { Logo } from "@/components/logo"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"

type ThemeMode = "light" | "dark" | "system"

const THEMES: Array<[ThemeMode, string, React.ElementType]> = [
  ["light", "Ljust läge", Sun],
  ["dark", "Mörkt läge", Moon],
  ["system", "Följ systemet", Monitor],
]

function applyTheme(mode: ThemeMode) {
  const dark =
    mode === "dark" ||
    (mode === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", dark)
  document.documentElement.style.colorScheme = dark ? "dark" : "light"
}

function ThemeToggle() {
  const [mode, setMode] = React.useState<ThemeMode>("system")

  React.useEffect(() => {
    // The inline head script applies the stored theme before paint.
    const stored = localStorage.getItem("theme")
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMode(stored === "light" || stored === "dark" ? stored : "system")
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => {
      if ((localStorage.getItem("theme") ?? "system") === "system") {
        applyTheme("system")
      }
    }
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])

  function pick(next: ThemeMode) {
    setMode(next)
    localStorage.setItem("theme", next)
    applyTheme(next)
  }

  return (
    <div
      role="radiogroup"
      aria-label="Tema"
      className="inline-flex h-8 items-center border"
    >
      {THEMES.map(([item, label, Icon], index) => {
        const active = mode === item
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={active}
            title={label}
            aria-label={label}
            onClick={() => pick(item)}
            className={cn(
              "inline-flex size-8 items-center justify-center transition-colors",
              index > 0 && "border-l",
              active
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            )}
          >
            <Icon size={14} />
          </button>
        )
      })}
    </div>
  )
}

const SECTION_ICONS: Record<string, React.ElementType> = {
  Start: House,
  Live: Broadcast,
  "Alla serier": Rows,
  Statistik: ChartBar,
  Spelare: Users,
}

function SidebarSearchButton({ onOpen }: { onOpen: () => void }) {
  const { isMobile, setOpenMobile } = useSidebar()

  return (
    <SidebarGroup className="pb-0">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            variant="outline"
            size="sm"
            aria-label="Öppna sökpalett"
            aria-keyshortcuts="Meta+K Control+K"
            title="Sök (⌘K)"
            className="justify-start text-muted-foreground"
            onClick={() => {
              if (isMobile) setOpenMobile(false)
              onOpen()
            }}
          >
            <SearchIcon />
            <span className="flex-1">Sök</span>
            <kbd className="pointer-events-none hidden border bg-muted px-1.5 py-0.5 font-sans text-[0.65rem] text-muted-foreground sm:inline-block [@media(pointer:coarse)]:hidden">
              ⌘K
            </kbd>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  )
}

function isItemActive(location: string, href: string) {
  const [path] = location.split("?")
  if (href === "/") return path === "/"
  const [hrefPath, hrefSearch] = href.split("?")
  if (hrefSearch) return path === hrefPath && location.includes(hrefSearch)
  return path === hrefPath || path.startsWith(hrefPath + "/")
}

export type NavGroup = {
  label: string
  items: { label: string; href: string }[]
}

export function AppShell({
  nav,
  location,
  children,
}: {
  nav: NavGroup[]
  location: string
  children: React.ReactNode
}) {
  const [liveCount, setLiveCount] = React.useState<number | null>(null)
  const [paletteOpen, setPaletteOpen] = React.useState(false)

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.isComposing) return
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k"
      ) {
        return
      }
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.closest("input, textarea, select") || target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      setPaletteOpen(true)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  React.useEffect(() => {
    let cancelled = false
    async function check() {
      try {
        const response = await fetch("/api/live", { cache: "no-store" })
        if (!response.ok) return
        const data = (await response.json()) as {
          matches: { status: string }[]
        }
        if (!cancelled) {
          setLiveCount(data.matches.filter((m) => m.status === "live").length)
        }
      } catch {
        // the next navigation retries
      }
    }
    check()
    return () => {
      cancelled = true
    }
  }, [location])

  return (
    <TooltipProvider>
      <SidebarProvider className="h-svh overflow-hidden">
        <Sidebar
          collapsible="offcanvas"
          className="group-data-[side=left]:border-r-0"
        >
          <SidebarContent className="scrollbar-subtle pt-3">
            <SidebarSearchButton onOpen={() => setPaletteOpen(true)} />
            {nav.map((group) => (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const Icon = SECTION_ICONS[item.label]
                    const active = isItemActive(location, item.href)
                    const liveHere =
                      item.href === "/live" && (liveCount ?? 0) > 0
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton asChild isActive={active}>
                          <a
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                          >
                            {Icon ? <Icon size={16} /> : null}
                            <span className="flex-1">{item.label}</span>
                            {liveHere ? (
                              <span className="flex items-center gap-1 text-[0.65rem] font-medium text-emerald-600">
                                <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                                {liveCount}
                              </span>
                            ) : null}
                          </a>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </SidebarContent>
          <SidebarFooter>
            <div className="flex items-center gap-1">
              <a
                href="https://github.com/rickyhugo/openfloorball"
                target="_blank"
                rel="noreferrer noopener"
                aria-label="Källkod på GitHub"
                title="Källkod på GitHub"
                className="inline-flex size-8 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <GithubLogo size={16} weight="fill" />
              </a>
              <div className="ml-auto">
                <ThemeToggle />
              </div>
            </div>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset className="h-svh overflow-hidden bg-sidebar">
          <div className="m-2 flex h-[calc(100svh-1rem)] flex-col overflow-hidden border bg-background md:m-3 md:h-[calc(100svh-1.5rem)]">
            <header className="z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-background/95 px-4">
              <SidebarTrigger
                title="Visa eller dölj meny"
                aria-label="Visa eller dölj meny"
              />
              <div className="ml-auto flex min-w-0 items-center gap-3 sm:gap-5">
                <button
                  type="button"
                  aria-label="Öppna sökpalett"
                  aria-keyshortcuts="Meta+K Control+K"
                  title="Sök (⌘K)"
                  onClick={() => setPaletteOpen(true)}
                  className="inline-flex h-9 shrink-0 items-center gap-2 border px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <SearchIcon />
                  <span className="hidden sm:inline">Sök</span>
                  <kbd className="hidden border px-1 text-[0.6rem] font-medium sm:inline">
                    ⌘K
                  </kbd>
                </button>
                <a
                  href="/"
                  aria-label="OpenFloorball, till startsidan"
                  title="OpenFloorball"
                  className="ml-1 flex shrink-0 items-center gap-2 border-l py-2 pl-4 text-foreground transition-colors hover:text-foreground/80 sm:ml-2 sm:gap-2.5 sm:pl-5"
                >
                  <Logo className="size-6" />
                  <span className="hidden font-heading text-sm font-semibold tracking-tight sm:inline">
                    OpenFloorball
                  </span>
                </a>
              </div>
            </header>
            <div className="scrollbar-subtle min-h-0 flex-1 overflow-y-auto">
              {children}
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </TooltipProvider>
  )
}
