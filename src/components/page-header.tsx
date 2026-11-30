import type * as React from "react"
import { Breadcrumbs, type Crumb } from "@/components/breadcrumbs"

export function PageHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: Crumb[]
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <header className="border-b pb-6">
      {eyebrow && eyebrow.length > 0 ? <Breadcrumbs items={eyebrow} /> : null}
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </h1>
        {children ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {children}
          </div>
        ) : null}
      </div>
      {description ? (
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          {description}
        </p>
      ) : null}
    </header>
  )
}
