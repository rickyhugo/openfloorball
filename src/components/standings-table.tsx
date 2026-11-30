import { useMemo, useState } from "react"
import { goalDifference, type Standing } from "@/lib/domain"
import { TeamPreviewLink } from "@/components/entity-preview"
import { cn } from "@/lib/utils"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

type SortKey =
  | "position"
  | "played"
  | "regulationWins"
  | "goalsFor"
  | "goalsAgainst"
  | "goalDifference"
  | "points"

type SortState = {
  key: SortKey
  direction: "asc" | "desc"
}

const DEFAULT_SORT: SortState = { key: "position", direction: "asc" }

const sortValue: Record<SortKey, (row: Standing) => number> = {
  position: (row) => row.position,
  played: (row) => row.played,
  regulationWins: (row) => row.regulationWins,
  goalsFor: (row) => row.goalsFor,
  goalsAgainst: (row) => row.goalsAgainst,
  goalDifference: (row) => goalDifference(row),
  points: (row) => row.points,
}

export type StandingTableProps = {
  competition: string
  season: string
  source: string
  updatedLabel: string
  rows: Standing[]
}

type SortableHeadProps = {
  sortKey: SortKey
  label: string
  description: string
  sort: SortState
  onSort: (key: SortKey) => void
  className?: string
}

function SortableHead({
  sortKey,
  label,
  description,
  sort,
  onSort,
  className,
}: SortableHeadProps) {
  const active = sort.key === sortKey
  const ariaSort = !active
    ? undefined
    : sort.direction === "asc"
      ? "ascending"
      : "descending"

  return (
    <TableHead aria-sort={ariaSort} className={cn("text-right", className)}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={description}
        aria-label={`Sortera efter ${description.toLowerCase()}`}
        className={cn(
          "ml-auto flex items-center justify-end gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
          active && "text-foreground"
        )}
      >
        {label}
        <span aria-hidden="true" className="inline-block w-3 text-[0.625rem]">
          {active ? (sort.direction === "asc" ? "↑" : "↓") : null}
        </span>
      </button>
    </TableHead>
  )
}

type StaticHeadProps = {
  label: string
  description: string
  className?: string
}

function StaticHead({ label, description, className }: StaticHeadProps) {
  return (
    <TableHead className={cn("text-right", className)}>
      <abbr title={description} className="no-underline">
        {label}
      </abbr>
    </TableHead>
  )
}

function formatGoalDifference(value: number): string {
  return value > 0 ? `+${value}` : String(value)
}

export function StandingTable({
  competition,
  season,
  source,
  rows,
}: StandingTableProps) {
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT)
  const [showAll, setShowAll] = useState(false)
  const mobileHidden = showAll ? undefined : "hidden sm:table-cell"
  const pad = "px-2"
  const optional = cn(pad, mobileHidden)
  const numericCell = "px-2 py-2.5 text-right tabular-nums"
  const optionalCell = cn(numericCell, mobileHidden)

  const sortedRows = useMemo(() => {
    const getValue = sortValue[sort.key]

    return [...rows].sort((a, b) => {
      const difference = getValue(a) - getValue(b)
      if (difference !== 0) {
        return sort.direction === "asc" ? difference : -difference
      }
      return a.position - b.position
    })
  }, [rows, sort])

  function handleSort(key: SortKey) {
    setSort((current) => {
      if (current.key === key) {
        return {
          key,
          direction: current.direction === "asc" ? "desc" : "asc",
        }
      }

      return { key, direction: key === "position" ? "asc" : "desc" }
    })
  }

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-end gap-3 sm:hidden">
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="shrink-0 text-xs font-medium underline decoration-border underline-offset-4"
        >
          {showAll ? "Visa färre" : "Visa alla kolumner"}
        </button>
      </div>

      <Table
        className={cn(
          "border-y",
          showAll ? "min-w-[46rem]" : "sm:min-w-[46rem]"
        )}
      >
        <TableCaption className="sr-only">
          Tabell för {competition} {season}
        </TableCaption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <SortableHead
              sortKey="position"
              label="#"
              description="Placering"
              sort={sort}
              onSort={handleSort}
              className="sticky left-0 z-20 w-10 bg-background px-2"
            />
            <TableHead className="sticky left-10 z-20 bg-background px-2 text-xs font-medium tracking-wider text-muted-foreground uppercase">
              Lag
            </TableHead>
            <SortableHead
              sortKey="played"
              label="S"
              description="Spelade matcher"
              sort={sort}
              onSort={handleSort}
              className={pad}
            />
            <SortableHead
              sortKey="regulationWins"
              label="V"
              description="Vinster i ordinarie tid"
              sort={sort}
              onSort={handleSort}
              className={optional}
            />
            <StaticHead
              label="ÖV"
              description="Övertidsvinster"
              className={optional}
            />
            <StaticHead
              label="ÖF"
              description="Övertidsförluster"
              className={optional}
            />
            <StaticHead
              label="F"
              description="Förluster i ordinarie tid"
              className={optional}
            />
            <SortableHead
              sortKey="goalsFor"
              label="GM"
              description="Gjorda mål"
              sort={sort}
              onSort={handleSort}
              className={optional}
            />
            <SortableHead
              sortKey="goalsAgainst"
              label="IM"
              description="Insläppta mål"
              sort={sort}
              onSort={handleSort}
              className={optional}
            />
            <SortableHead
              sortKey="goalDifference"
              label="MS"
              description="Målskillnad"
              sort={sort}
              onSort={handleSort}
              className={pad}
            />
            <SortableHead
              sortKey="points"
              label="P"
              description="Poäng"
              sort={sort}
              onSort={handleSort}
              className={pad}
            />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sortedRows.map((row) => (
            <TableRow key={row.teamId} className="group/row">
              <TableCell className="sticky left-0 z-10 w-10 bg-background px-2 py-2.5 text-right text-muted-foreground tabular-nums group-hover/row:bg-muted/50">
                {row.position}
              </TableCell>
              <TableCell className="sticky left-10 z-10 max-w-40 truncate bg-background px-2 py-2.5 font-medium group-hover/row:bg-muted/50 sm:max-w-none">
                {row.teamHref ? (
                  <TeamPreviewLink
                    href={row.teamHref}
                    className="hover:underline"
                  >
                    {row.teamName}
                  </TeamPreviewLink>
                ) : (
                  row.teamName
                )}
              </TableCell>
              <TableCell className={numericCell}>{row.played}</TableCell>
              <TableCell className={optionalCell}>
                {row.regulationWins}
              </TableCell>
              <TableCell className={optionalCell}>{row.overtimeWins}</TableCell>
              <TableCell className={optionalCell}>
                {row.overtimeLosses}
              </TableCell>
              <TableCell className={optionalCell}>
                {row.regulationLosses}
              </TableCell>
              <TableCell className={optionalCell}>{row.goalsFor}</TableCell>
              <TableCell className={optionalCell}>{row.goalsAgainst}</TableCell>
              <TableCell className={numericCell}>
                {formatGoalDifference(goalDifference(row))}
              </TableCell>
              <TableCell className={cn(numericCell, "font-semibold")}>
                {row.points}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <footer className="text-xs text-muted-foreground">
        Källa:{" "}
        <a
          href={`https://${source}`}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-border underline-offset-4 hover:text-foreground"
        >
          {source}
        </a>
      </footer>
    </section>
  )
}
