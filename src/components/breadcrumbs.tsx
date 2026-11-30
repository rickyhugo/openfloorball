import type * as React from "react"

export type Crumb = { href?: string; label: string; external?: boolean }

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  if (items.length === 0) return null
  return (
    <nav
      aria-label="Brödsmulor"
      className="text-xs tracking-wider text-muted-foreground uppercase"
    >
      <ol className="flex flex-wrap items-center">
        {items.map((crumb, index) => {
          const middle = items.length > 2 && index < items.length - 2
          return (
            <li
              key={`${crumb.label}-${index}`}
              className={
                middle ? "hidden items-center sm:flex" : "flex items-center"
              }
            >
              {index > 0 ? (
                <span
                  className={
                    items.length > 2 && index === items.length - 2
                      ? "mx-2 hidden sm:inline"
                      : "mx-2"
                  }
                >
                  /
                </span>
              ) : null}
              {crumb.href ? (
                <a
                  href={crumb.href}
                  target={crumb.external ? "_blank" : undefined}
                  rel={crumb.external ? "noreferrer" : undefined}
                  className="underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  {crumb.label}
                </a>
              ) : (
                <span aria-current="page">{crumb.label}</span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
