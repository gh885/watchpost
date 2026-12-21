const HEADER_BYTES = 32
const STATE_INDEX = 0
const ITERATION_INDEX = 1
const LENGTH_INDEX = 2

export type WatchdogSlot = {
  readonly buffer: SharedArrayBuffer
  readonly maxPayloadBytes: number
  readonly begin: (iteration: number, payload: Uint8Array, nowMs: number) => void
  readonly end: () => void
  readonly inspect: () => {
    readonly running: boolean
    readonly iteration: number
    readonly startMs: number
    readonly payload: Uint8Array
  }
}

export const attachWatchdogSlot = (
  buffer: SharedArrayBuffer,
  maxPayloadBytes: number,
): WatchdogSlot => {
  const control = new Int32Array(buffer, 0, 4)
  const timing = new Float64Array(buffer, 16, 2)
  const payloadView = new Uint8Array(buffer, HEADER_BYTES, maxPayloadBytes)

  const begin = (iteration: number, payload: Uint8Array, nowMs: number): void => {
    const length = Math.min(payload.byteLength, maxPayloadBytes)
    payloadView.set(payload.subarray(0, length), 0)
    Atomics.store(control, ITERATION_INDEX, iteration)
    Atomics.store(control, LENGTH_INDEX, length)
    timing[0] = nowMs
    Atomics.store(control, STATE_INDEX, 1)
  }

  const end = (): void => {
    Atomics.store(control, STATE_INDEX, 0)
  }

  const inspect = () => {
    const running = Atomics.load(control, STATE_INDEX) === 1
    const iteration = Atomics.load(control, ITERATION_INDEX)
    const length = Math.min(Math.max(Atomics.load(control, LENGTH_INDEX), 0), maxPayloadBytes)
    const startMs = timing[0] ?? 0
    return {
      running,
      iteration,
      startMs,
      payload: payloadView.slice(0, length),
    }
  }

  return { buffer, maxPayloadBytes, begin, end, inspect }
}

export const createWatchdogSlot = (maxPayloadBytes: number): WatchdogSlot =>
  attachWatchdogSlot(new SharedArrayBuffer(HEADER_BYTES + maxPayloadBytes), maxPayloadBytes)
