import { fromUnixTime, intlFormat } from "date-fns"

export function formatTime(seconds: number, locale: string): string {
  return intlFormat(fromUnixTime(seconds), { dateStyle: "medium", timeStyle: "short" }, { locale })
}
