import { Redirect, Stack } from 'expo-router'
import { useIdentity } from '@/data'

export default function SocialLayout() {
  const { userId, loading } = useIdentity()
  if (loading) return null
  if (!userId) return <Redirect href="/welcome" />
  return <Stack screenOptions={{ headerShown: false }} />
}
