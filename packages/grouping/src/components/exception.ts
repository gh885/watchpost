import type { Exception } from "@watchpost/interfaces"
import { normalizeValue } from "../value.ts"
import { frameComponents } from "./frames.ts"

export const exceptionComponents = (
  exception: Exception | undefined,
): ReadonlyArray<string> | undefined => {
  if (exception === undefined || exception.values.length === 0) return undefined
  return exception.values.map((value) => {
    const frames = frameComponents(value.stacktrace?.frames ?? [])
    return JSON.stringify([
      value.type ?? null,
      frames.length > 0
        ? ["stacktrace", ...frames]
        : ["value", normalizeValue(value.value ?? "<unlabeled>")],
    ])
  })
}
