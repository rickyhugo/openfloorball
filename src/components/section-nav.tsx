import * as React from "react"
import { cn } from "@/lib/utils"

export type SectionNavItem = { id: string; label: string }

function findScroller(start: HTMLElement) {
  let node = start.parentElement
  while (node) {
    const overflowY = getComputedStyle(node).overflowY
    if (overflowY === "auto" || overflowY === "scroll") return node
    node = node.parentElement
  }
  return null
}

export function SectionNav({ items }: { items: SectionNavItem[] }) {
  const navRef = React.useRef<HTMLDivElement>(null)
  const [active, setActive] = React.useState("")

  React.useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const scroller = findScroller(nav)
    const sections = items
      .map((item) => document.getElementById(item.id))
      .filter((section): section is HTMLElement => section !== null)
    if (sections.length === 0) return

    let frame = 0
    const update = () => {
      frame = 0
      const threshold =
        (scroller?.getBoundingClientRect().top ?? 0) +
        (nav.offsetHeight || 44) +
        16
      let current = ""
      for (const section of sections) {
        if (section.getBoundingClientRect().top > threshold) break
        current = section.id
      }
      if (
        scroller &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
      ) {
        current = sections[sections.length - 1].id
      }
      setActive(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    schedule()
    const scrollTarget: EventTarget = scroller ?? window
    scrollTarget.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      scrollTarget.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
    }
  }, [items])

  React.useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const chip = nav.querySelector<HTMLElement>(`[data-section="${active}"]`)
    if (!chip) {
      nav.scrollTo({ left: 0, behavior: "smooth" })
      return
    }
    const left = chip.offsetLeft - (nav.clientWidth - chip.clientWidth) / 2
    nav.scrollTo({ left: Math.max(0, left), behavior: "smooth" })
  }, [active])

  if (items.length === 0) return null

  return (
    <div
      ref={navRef}
      className="sticky top-0 z-20 -mx-4 mt-4 border-y bg-background/95 px-4 backdrop-blur md:hidden"
    >
      <nav
        aria-label="Hoppa till avsnitt"
        className="flex h-11 items-center gap-1.5 overflow-x-auto"
      >
        {items.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            data-section={item.id}
            aria-current={active === item.id ? "location" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center border px-3 text-xs transition-colors",
              active === item.id
                ? "border-foreground bg-foreground text-background"
                : "bg-background text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </a>
        ))}
      </nav>
    </div>
  )
}
