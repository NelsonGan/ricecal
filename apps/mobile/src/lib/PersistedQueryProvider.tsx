import { IsRestoringProvider, QueryClientProvider } from '@tanstack/react-query'
import { persistQueryClientRestore } from '@tanstack/react-query-persist-client'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { persistOptions, queryClient, saveOnChange } from './query'

/**
 * The library's `PersistQueryClientProvider`, except that a change to the cache
 * costs nothing until it is written: see `saveOnChange`. The library's own
 * subscription cannot be swapped from outside, so this is its few lines again.
 */
export function PersistedQueryProvider({ children }: { children: ReactNode }) {
  const [restoring, setRestoring] = useState(true)
  const didRestore = useRef(false)

  useEffect(() => {
    if (!didRestore.current) {
      didRestore.current = true
      persistQueryClientRestore({ queryClient, ...persistOptions })
        // A snapshot that cannot be read has been thrown away; start without it.
        .catch(() => {})
        .finally(() => setRestoring(false))
    }
    // Not while restoring, or the first save could go out before the snapshot
    // it replaces has been read.
    return restoring ? undefined : saveOnChange()
  }, [restoring])

  return (
    <QueryClientProvider client={queryClient}>
      <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>
    </QueryClientProvider>
  )
}
