export function prefetch(promise: Promise<unknown>): void {
  void promise.catch(() => undefined)
}
