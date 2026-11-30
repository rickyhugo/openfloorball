"use client"

import * as React from "react"
import { CaretDown, Check } from "@phosphor-icons/react"
import { cn } from "@/lib/utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

export type FilterOption = { value: string; label: string; group?: string }

function go(
  params: Record<string, string>,
  param: string,
  value: string,
  basePath: string,
  clear: string[]
) {
  const search = new URLSearchParams(params)
  if (value) search.set(param, value)
  else search.delete(param)
  for (const key of [...clear, "page"]) search.delete(key)
  const query = search.toString()
  window.location.assign(query ? `${basePath}?${query}` : basePath)
}

export function FilterSelect({
  label,
  param,
  value,
  options,
  params,
  basePath,
  clear = [],
}: {
  label: string
  param: string
  value: string
  options: FilterOption[]
  params: Record<string, string>
  basePath: string
  clear?: string[]
}) {
  return (
    <Select
      value={value || "__all"}
      onValueChange={(next) =>
        go(params, param, next === "__all" ? "" : next, basePath, clear)
      }
    >
      <SelectTrigger
        aria-label={label}
        className="h-8 min-w-36 rounded-none border bg-background px-2.5 text-xs"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="rounded-none">
        {options.map((option) => (
          <SelectItem
            key={option.value || "__all"}
            value={option.value || "__all"}
            className="text-xs"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function FilterCombobox({
  label,
  param,
  value,
  options,
  params,
  basePath,
  clear = [],
}: {
  label: string
  param: string
  value: string
  options: FilterOption[]
  params: Record<string, string>
  basePath: string
  clear?: string[]
}) {
  const [open, setOpen] = React.useState(false)
  const all = options[0]
  const selected = options.find((option) => option.value === value) ?? all
  const groups = [...new Set(options.slice(1).map((option) => option.group))]
  const pick = (next: string) => {
    go(params, param, next, basePath, clear)
    setOpen(false)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          className="inline-flex h-8 max-w-full min-w-48 items-center justify-between gap-2 border bg-background px-2.5 text-xs transition-colors hover:bg-muted"
        >
          <span className="truncate">{selected.label}</span>
          <CaretDown
            size={16}
            className="pointer-events-none shrink-0 text-muted-foreground"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-64 rounded-none border p-0"
      >
        <Command>
          <CommandInput
            placeholder={`Sök ${label.toLowerCase()}`}
            className="h-8 text-xs"
          />
          <CommandList>
            <CommandEmpty className="px-2 py-3 text-xs text-muted-foreground">
              Inga träffar.
            </CommandEmpty>
            <CommandItem
              value="__all"
              onSelect={() => pick("")}
              className="text-xs"
            >
              <Check
                size={12}
                className={cn(value ? "opacity-0" : "opacity-100")}
              />
              {all.label}
            </CommandItem>
            {groups.map((group) =>
              group ? (
                <CommandGroup key={group} heading={group}>
                  {options
                    .filter((option) => option.group === group)
                    .map((option) => (
                      <CommandItem
                        key={option.value}
                        value={`${group} ${option.label}`}
                        onSelect={() => pick(option.value)}
                        className="text-xs"
                      >
                        <Check
                          size={12}
                          className={cn(
                            option.value === value ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {option.label}
                      </CommandItem>
                    ))}
                </CommandGroup>
              ) : (
                options
                  .filter((option) => !option.group && option.value)
                  .map((option) => (
                    <CommandItem
                      key={option.value}
                      value={option.label}
                      onSelect={() => pick(option.value)}
                      className="text-xs"
                    >
                      <Check
                        size={12}
                        className={cn(
                          option.value === value ? "opacity-100" : "opacity-0"
                        )}
                      />
                      {option.label}
                    </CommandItem>
                  ))
              )
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
