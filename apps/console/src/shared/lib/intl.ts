const dateFormats = new Map<string, Intl.DateTimeFormat>()
const numberFormats = new Map<string, Intl.NumberFormat>()

export function dateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = JSON.stringify([locale, options])
  const cached = dateFormats.get(key)
  if (cached !== undefined) return cached
  const formatter = new Intl.DateTimeFormat(locale, options)
  dateFormats.set(key, formatter)
  return formatter
}

export function numberFormat(
  locale: string,
  options: Intl.NumberFormatOptions = {},
): Intl.NumberFormat {
  const key = JSON.stringify([locale, options])
  const cached = numberFormats.get(key)
  if (cached !== undefined) return cached
  const formatter = new Intl.NumberFormat(locale, options)
  numberFormats.set(key, formatter)
  return formatter
}
