import { Redirect } from 'expo-router'
import type { ReactNode } from 'react'

import { useIdentity } from '@/data'

/** A cold deep link must wait for the keychain before mounting account queries. */
export function SessionGate({ children }: { children: ReactNode }) {
  const { userId, loading } = useIdentity()
  if (loading) return null
  if (!userId) return <Redirect href="/welcome" />
  return children
}
