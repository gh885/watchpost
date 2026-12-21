export const minimizeInput = async (
  input: Uint8Array,
  reproduces: (candidate: Uint8Array) => Promise<boolean>,
  maxSteps = 120,
): Promise<Uint8Array> => {
  let best: Uint8Array = input.slice()
  let steps = 0

  if (best.byteLength > 0 && steps < maxSteps) {
    steps += 1
    const empty = new Uint8Array(0)
    if (await reproduces(empty)) return empty
  }

  let chunkSize = Math.max(1, Math.floor(best.byteLength / 2))
  while (chunkSize >= 1 && best.byteLength > 1 && steps < maxSteps) {
    let shrunk = false
    for (let offset = 0; offset < best.byteLength && steps < maxSteps; offset += chunkSize) {
      const end = Math.min(best.byteLength, offset + chunkSize)
      const candidate = new Uint8Array(best.byteLength - (end - offset))
      candidate.set(best.subarray(0, offset), 0)
      candidate.set(best.subarray(end), offset)
      steps += 1
      if (await reproduces(candidate)) {
        best = candidate
        shrunk = true
        break
      }
    }
    if (!shrunk) chunkSize = Math.floor(chunkSize / 2)
  }

  return best
}
