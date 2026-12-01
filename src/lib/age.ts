export function ageFromBirthDate(birthDate: string | null) {
  if (!birthDate) return null
  const [year, month, day] = birthDate.split("-").map(Number)
  if (!year || !month || !day) return null
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Stockholm",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number)
  const years = todayYear - year
  if (todayMonth < month || (todayMonth === month && todayDay < day)) {
    return years - 1 >= 0 ? years - 1 : null
  }
  return years >= 0 ? years : null
}
