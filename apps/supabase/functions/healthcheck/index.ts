// A smoke test for the three things every other function here depends on, with
// no business logic of its own:
//
//   1. Auth passthrough: the caller's JWT reaches the function and resolves to a
//      user, with no custom authorizer in between.
//   2. Secrets: a value set via `supabase secrets set` is readable at runtime.
//   3. R2 presigning: a presigned PUT URL can be minted. It says whether, and
//      never hands the URL out: uploads are signed by `photos`, which limits them.
//
// When a deploy goes wrong this says which of the three broke, which the scan and
// photo endpoints cannot answer about themselves.
//
// `verify_jwt = false` in config.toml is deliberate: this function inspects the
// Authorization header itself so it can report why auth failed, rather than being
// rejected by the platform with an opaque 401.

import { createClient } from '@supabase/supabase-js'

import { r2Configured, signPut } from '../_shared/r2.ts'

interface HealthcheckResponse {
  ok: boolean
  userId: string | null
  authError: string | null
  secretPresent: boolean
  /** Always null. Kept so the answer keeps its shape. */
  uploadUrl: null
  uploadSigning: boolean
  uploadError: string | null
}

function json(body: HealthcheckResponse, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/**
 * Why a presigned PUT cannot be minted, or null when it can. Not an error when
 * the R2 credentials are not set, so the auth half of this endpoint still
 * answers on a stack that has no Cloudflare.
 */
async function signingProblem(): Promise<string | null> {
  if (!r2Configured()) return 'R2 secrets not set'
  try {
    await signPut('healthcheck/probe.bin')
    return null
  } catch (error) {
    console.error('[healthcheck] signing failed:', error)
    return 'signing failed'
  }
}

Deno.serve(async (req: Request) => {
  const secretPresent = Boolean(Deno.env.get('DUMMY_SECRET'))
  const authHeader = req.headers.get('Authorization')

  if (!authHeader) {
    return json(
      {
        ok: false,
        userId: null,
        authError: 'missing Authorization header',
        secretPresent,
        uploadUrl: null,
        uploadSigning: false,
        uploadError: null,
      },
      401,
    )
  }

  // Forwarding the caller's Authorization header is what makes auth.getUser()
  // resolve to the caller rather than to the anon role.
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } },
  )

  const { data, error } = await supabase.auth.getUser()
  const userId = data.user?.id ?? null

  if (error || !userId) {
    return json(
      {
        ok: false,
        userId: null,
        authError: error?.message ?? 'no user for token',
        secretPresent,
        uploadUrl: null,
        uploadSigning: false,
        uploadError: null,
      },
      401,
    )
  }

  const uploadError = await signingProblem()

  return json({
    ok: true,
    userId,
    authError: null,
    secretPresent,
    uploadUrl: null,
    uploadSigning: uploadError === null,
    uploadError,
  })
})
