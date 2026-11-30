import { cn } from "@/lib/utils"

export function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", className)}
    >
      <circle cx="6.5" cy="6.5" r="4.25" />
      <path d="m9.8 9.8 3.7 3.7" />
    </svg>
  )
}
