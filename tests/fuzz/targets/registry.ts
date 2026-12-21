import type { FuzzTarget } from "../engine/target.ts"
import { artifactsZipTarget } from "./artifacts-zip.ts"
import { relayEnvelopeTarget } from "./relay-envelope.ts"
import { scrubTarget } from "./scrub.ts"
import { symbolicationTarget } from "./symbolication.ts"

export const FUZZ_TARGETS: readonly FuzzTarget[] = [
  artifactsZipTarget,
  symbolicationTarget,
  scrubTarget,
  relayEnvelopeTarget,
]

export const findFuzzTarget = (name: string): FuzzTarget | undefined =>
  FUZZ_TARGETS.find((target) => target.name === name)
