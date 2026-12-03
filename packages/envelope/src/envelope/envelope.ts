import type { EnvelopeHeader, ItemHeader } from "./header.ts"

export type EnvelopeItem = {
  header: ItemHeader
  payload: Uint8Array
}

export type Envelope = {
  header: EnvelopeHeader
  items: EnvelopeItem[]
}
