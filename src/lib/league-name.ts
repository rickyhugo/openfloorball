const PATTERNS = [/SSL/i, /F-Liiga/i, /L-UPL/i]

export function shortLeagueName(name: string) {
  const pattern = PATTERNS.find((pattern) => pattern.test(name))
  if (!pattern) return name.replace(/\s*\(.*\)\s*$/, "").trim()
  const gender = /Damer/i.test(name) ? "Damer" : "Herrar"
  return `${pattern.source} ${gender}`
}
