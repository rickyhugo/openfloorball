import * as React from "react"

import { cn } from "@/lib/utils"

function Logo({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-5 shrink-0", className)}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2.1 10a7.4 7.4 0 1 0 14.8 0a7.4 7.4 0 1 0 -14.8 0ZM8.65 5.6a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM5.95 8.02a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM11.35 8.02a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM7.25 11.54a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM10.05 11.54a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM8.65 14.4a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM5.75 13.3a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM11.55 13.3a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0Z"
      />
      <path d="M17.6 25.9 25.3 5.2l2.3.9-7.7 20.7z" />
      <path d="M2.5 24.4h16.2l3.3-2.9h5v3a2.4 2.4 0 0 1-2.4 2.4H2.5z" />
    </svg>
  )
}

export { Logo }
