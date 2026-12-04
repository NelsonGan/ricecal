/**
 * A database write the answer does not depend on, finished after the response
 * is sent (`EdgeRuntime.waitUntil`). A failure is logged, never thrown: these
 * were unchecked inserts before they moved here, and a scan must not fail
 * because its working notes did not save.
 */
export function writeBehind(label: string, work: PromiseLike<{ error: unknown }>): void {
  const settled = Promise.resolve(work).then(
    ({ error }) => {
      if (error) console.error(`[${label}] background write failed`, error)
    },
    (error) => console.error(`[${label}] background write failed`, error),
  )
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
    .EdgeRuntime
  runtime?.waitUntil?.(settled)
}
