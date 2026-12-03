/**
 * RevenueCat answers 200 when every attribute saved. `$fbAnonId` is write-once:
 * sending it again while it exists, as every launch does (what was delivered is
 * kept in memory only), answers 400 with error 8215 for that key alone, and the
 * other attributes still save. That answer counts as delivered too; any other
 * error does not.
 */
async function acknowledged(response: Response): Promise<boolean> {
  if (response.status === 200) return true
  if (response.status !== 400) return false
  try {
    const body = (await response.json()) as {
      attribute_errors?: { code?: number; key_name?: string }[]
    }
    const errors = body.attribute_errors ?? []
    return (
      errors.length > 0 &&
      errors.every((error) => error.key_name === '$fbAnonId' && error.code === 8215)
    )
  } catch {
    return false
  }
}

/**
 * SDK attribute setters cache locally; only a successful HTTP response confirms
 * delivery. A null value deletes the attribute.
 */
export async function deliverRevenueAttributes(
  apiKey: string,
  userId: string,
  values: Record<string, string | null>,
  request: typeof fetch = fetch,
  timeoutMs = 5000,
): Promise<boolean> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        controller.abort()
        resolve(false)
      }, timeoutMs)
    })
    const updatedAt = Date.now()
    const delivery = request(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}/attributes`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attributes: Object.fromEntries(
            Object.entries(values).map(([key, value]) => [
              key,
              { value, updated_at_ms: updatedAt },
            ]),
          ),
        }),
        signal: controller.signal,
      },
    ).then(acknowledged, () => false)
    return await Promise.race([delivery, timeout])
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
