import { InvalidError } from "@watchpost/failure"

export const invalidFailure = (reason: string) => new InvalidError({ reason })
