import * as React from "react"
import {
  Broadcast,
  CaretRight,
  GithubLogo,
  House,
  Monitor,
  Moon,
  Rows,
  Sun,
} from "@phosphor-icons/react"
import { Collapsible } from "radix-ui"
import { cn } from "@/lib/utils"
import { SearchBox } from "@/components/search-box"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"

type ThemeMode = "light" | "dark" | "system"

const THEME_ORDER: ThemeMode[] = ["light", "dark", "system"]

function applyTheme(mode: ThemeMode) {
  const dark =
    mode === "dark" ||
    (mode === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", dark)
  document.documentElement.style.colorScheme = dark ? "dark" : "light"
  return dark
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

  const labels: Record<ThemeMode, string> = {
    light: "Ljust läge",
    dark: "Mörkt läge",
    system: "Följ systemet",
  }
  const icons = { light: Sun, dark: Moon, system: Monitor }

  return (
    <div
      role="radiogroup"
      aria-label="Tema"
      className="inline-flex h-8 items-center border"
    >
      {THEME_ORDER.map((item, index) => {
        const Icon = icons[item]
        const active = mode === item
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={active}
            title={labels[item]}
            aria-label={labels[item]}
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
}

function isItemActive(location: string, href: string) {
  const [path] = location.split("?")
  if (href === "/") return path === "/"
  const [hrefPath, hrefSearch] = href.split("?")
  if (hrefSearch) return path === hrefPath && location.includes(hrefSearch)
  return path === hrefPath || path.startsWith(hrefPath + "/")
}

export type NavCountry = {
  label: string
  items: { label: string; href: string }[]
}

export type NavGroup = {
  label: string
  items?: { label: string; href: string }[]
  countries?: NavCountry[]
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
      <SidebarProvider>
        <Sidebar collapsible="offcanvas">
          <SidebarHeader>
            <a
              href="/"
              className="px-2 py-1.5 font-heading text-lg font-semibold tracking-tight"
            >
              OpenFloorball
            </a>
          </SidebarHeader>
          <SidebarContent>
            {nav.map((group) => (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                {group.countries?.length ? (
                  <SidebarMenu>
                    {group.countries.map((country) => {
                      const openByDefault = country.items.some((item) =>
                        isItemActive(location, item.href)
                      )
                      return (
                        <Collapsible.Root
                          key={country.label}
                          defaultOpen={openByDefault}
                          className="group/country"
                        >
                          <SidebarMenuItem>
                            <Collapsible.Trigger asChild>
                              <SidebarMenuButton className="w-full">
                                <span className="flex-1 text-left">
                                  {country.label}
                                </span>
                                <CaretRight
                                  size={14}
                                  className="transition-transform group-data-[state=open]/country:rotate-90"
                                />
                              </SidebarMenuButton>
                            </Collapsible.Trigger>
                            <Collapsible.Content>
                              <SidebarMenuSub>
                                {country.items.map((item) => (
                                  <SidebarMenuSubItem key={item.href}>
                                    <SidebarMenuSubButton
                                      asChild
                                      isActive={isItemActive(
                                        location,
                                        item.href
                                      )}
                                    >
                                      <a href={item.href}>{item.label}</a>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                ))}
                              </SidebarMenuSub>
                            </Collapsible.Content>
                          </SidebarMenuItem>
                        </Collapsible.Root>
                      )
                    })}
                  </SidebarMenu>
                ) : (
                  <SidebarMenu>
                    {(group.items ?? []).map((item) => {
                      const Icon = SECTION_ICONS[item.label]
                      const liveHere =
                        item.href === "/live" && (liveCount ?? 0) > 0
                      return (
                        <SidebarMenuItem key={item.href}>
                          <SidebarMenuButton
                            asChild
                            isActive={isItemActive(location, item.href)}
                          >
                            <a href={item.href}>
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
                )}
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
        <SidebarInset>
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur">
            <SidebarTrigger
              title="Visa eller dölj meny"
              aria-label="Visa eller dölj meny"
            />
            <div className="ml-auto flex min-w-0 items-center gap-2">
              <div className="w-full max-w-sm min-w-0">
                <SearchBox />
              </div>
            </div>
          </header>
          {children}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
