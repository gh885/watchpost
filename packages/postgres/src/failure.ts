import { CorruptError, UnavailableError, withCause } from "@watchpost/model"

export const toUnavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

export const toCorrupt = (cause: unknown) => withCause(new CorruptError(), cause)
