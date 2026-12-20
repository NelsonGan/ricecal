import { assert, assertEquals } from 'jsr:@std/assert@1'
import type { Meter } from './entitlement.ts'
import { ICON_INSTRUCTION } from './icons.ts'
import { chatJSON } from './llm.ts'
import { type AiSpan, type Generation, generationEvent } from './posthog.ts'
import { BUNDLED_PROMPTS } from './prompt-catalog.ts'
import {
  clearPromptCache,
  hostedSystem,
  PROMPT_NAMES,
  render,
  resolveSystem,
  templateOf,
} from './prompts.ts'

const realFetch = globalThis.fetch

/** Answers prompt fetches from `answer`, counting them. */
function fakePostHog(answer: (name: string) => Response | Promise<Response>) {
  const asked: string[] = []
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input)
    const name = decodeURIComponent(url.match(/llm_prompts\/name\/([^/]+)\//)?.[1] ?? '')
    asked.push(name)
    return Promise.resolve(answer(name))
  }) as typeof fetch
  return asked
}

function withKey(fn: () => Promise<void>) {
  return async () => {
    Deno.env.set('POSTHOG_PROMPTS_API_KEY', 'phx_test')
    clearPromptCache()
    try {
      await fn()
    } finally {
      globalThis.fetch = realFetch
      Deno.env.delete('POSTHOG_PROMPTS_API_KEY')
      clearPromptCache()
    }
  }
}

const hosted = (prompt: string, version: number) =>
  new Response(JSON.stringify({ prompt, version }), { status: 200 })

Deno.test('every prompt name has a copy in the code', () => {
  for (const name of PROMPT_NAMES) assert(BUNDLED_PROMPTS[name]?.trim(), name)
})

// What PostHog holds must render back into exactly what the code would send,
// or moving the label to the uploaded version changes the prompt.
Deno.test('every uploaded template renders back into the code copy', () => {
  for (const name of PROMPT_NAMES) {
    const bundled = BUNDLED_PROMPTS[name]
    assertEquals(render(templateOf(bundled)), bundled, name)
  }
})

Deno.test('the icon list is a variable, not text in PostHog', () => {
  const template = templateOf(BUNDLED_PROMPTS['describe-meal'])
  assert(template.includes('{{icon_instruction}}'))
  assert(!template.includes(ICON_INSTRUCTION))
})

Deno.test('with no key the code copy is sent and PostHog is never asked', async () => {
  Deno.env.delete('POSTHOG_PROMPTS_API_KEY')
  clearPromptCache()
  const asked = fakePostHog(() => hosted('never', 1))
  try {
    const { text, prompts } = await resolveSystem(
      hostedSystem({ name: 'pick-candidate', bundled: 'the code copy' }),
    )
    assertEquals(text, 'the code copy')
    assertEquals(prompts, [
      { name: 'pick-candidate', version: null, source: 'bundled', fallback: 'no_key' },
    ])
    assertEquals(asked, [])
  } finally {
    globalThis.fetch = realFetch
  }
})

Deno.test(
  'the production version is sent, with the icon list filled in',
  withKey(async () => {
    fakePostHog(() => hosted('Hosted. {{icon_instruction}}', 4))
    const { text, prompts } = await resolveSystem(
      hostedSystem({ name: 'describe-meal', bundled: 'the code copy' }),
    )
    assertEquals(text, `Hosted. ${ICON_INSTRUCTION}`)
    assertEquals(prompts, [{ name: 'describe-meal', version: 4, source: 'posthog' }])
  }),
)

Deno.test(
  'a photo with a note is two prompts, joined in order',
  withKey(async () => {
    fakePostHog((name) => hosted(name === 'analyse-photo' ? 'Photo.' : ' Note.', 2))
    const { text, prompts } = await resolveSystem(
      hostedSystem(
        { name: 'analyse-photo', bundled: 'a' },
        { name: 'analyse-photo-note', bundled: 'b' },
      ),
    )
    assertEquals(text, 'Photo. Note.')
    assertEquals(
      prompts.map((p) => p.name),
      ['analyse-photo', 'analyse-photo-note'],
    )
  }),
)

Deno.test(
  'an error, an empty prompt or a network failure falls back to the code copy, saying why',
  withKey(async () => {
    const cases: Array<[() => Response | Promise<Response>, string]> = [
      // A prompt with no `production` label answers 404, which is what every
      // scan prompt did in November 2026.
      [() => new Response('nope', { status: 404 }), 'not_found'],
      [() => new Response('', { status: 403 }), 'refused'],
      [() => new Response('', { status: 401 }), 'refused'],
      [() => new Response('', { status: 502 }), 'http_error'],
      [() => hosted('  ', 3), 'invalid'],
      [() => new Response('<html>Bad gateway</html>', { status: 200 }), 'invalid'],
      [() => Promise.reject(new TypeError('network down')), 'network'],
      [() => Promise.reject(new DOMException('slow', 'TimeoutError')), 'timeout'],
    ]
    for (const [answer, why] of cases) {
      clearPromptCache()
      fakePostHog(answer)
      const { text, prompts } = await resolveSystem(
        hostedSystem({ name: 'describe-recipe', bundled: 'the code copy' }),
      )
      assertEquals(text, 'the code copy')
      assertEquals(prompts[0].source, 'bundled')
      assertEquals(prompts[0].fallback, why)
    }
  }),
)

Deno.test(
  'a fetched prompt carries no fallback, and a miss keeps its reason while it waits',
  withKey(async () => {
    fakePostHog(() => new Response('', { status: 404 }))
    const system = hostedSystem({ name: 'estimate-nutrition', bundled: 'code' })
    assertEquals((await resolveSystem(system, 0)).prompts[0].fallback, 'not_found')
    // Not asked again inside the minute, and still says why.
    assertEquals((await resolveSystem(system, 30_000)).prompts[0].fallback, 'not_found')

    fakePostHog(() => hosted('hosted', 5))
    const { prompts } = await resolveSystem(system, 61_000)
    assertEquals(prompts, [{ name: 'estimate-nutrition', version: 5, source: 'posthog' }])
  }),
)

Deno.test('a missing key is warned about once per isolate, and only where calls are captured', async () => {
  const previousUrl = Deno.env.get('SUPABASE_URL')
  const realWarn = console.warn
  const warned: string[] = []
  console.warn = (...args: unknown[]) => void warned.push(args.join(' '))
  Deno.env.delete('POSTHOG_PROMPTS_API_KEY')
  try {
    const system = hostedSystem({ name: 'pick-candidate', bundled: 'code' })
    Deno.env.set('SUPABASE_URL', 'http://kong:8000')
    clearPromptCache()
    await resolveSystem(system, 0)
    assertEquals(warned, [])

    Deno.env.set('SUPABASE_URL', 'https://example.supabase.co')
    clearPromptCache()
    await resolveSystem(system, 0)
    await resolveSystem(hostedSystem({ name: 'describe-meal', bundled: 'code' }), 0)
    await resolveSystem(system, 120_000)
    assertEquals(warned.length, 1)
    assert(warned[0].includes('POSTHOG_PROMPTS_API_KEY'))
  } finally {
    console.warn = realWarn
    if (previousUrl === undefined) Deno.env.delete('SUPABASE_URL')
    else Deno.env.set('SUPABASE_URL', previousUrl)
    clearPromptCache()
  }
})

Deno.test(
  'a fetched prompt is cached, and kept through a failed refresh',
  withKey(async () => {
    const asked = fakePostHog(() => hosted('v1', 1))
    const system = hostedSystem({ name: 'suggest-meals', bundled: 'code' })
    await resolveSystem(system, 0)
    await resolveSystem(system, 10 * 60 * 1000)
    assertEquals(asked.length, 1)

    // Past the 30 minutes, PostHog is asked again; when it fails, the cached
    // version is still what goes out, and it is not asked again for a minute.
    const failing = fakePostHog(() => new Response('', { status: 500 }))
    const later = 31 * 60 * 1000
    assertEquals((await resolveSystem(system, later)).text, 'v1')
    assertEquals((await resolveSystem(system, later + 30_000)).text, 'v1')
    assertEquals(failing.length, 1)
  }),
)

/**
 * A fake PostHog and a fake `hosted_prompt_cache` behind one fetch, with the
 * service role set so the store is used. Returns what each side was asked.
 */
function withStore(
  rows:
    | { name: string; version: number; template: string; fetched_at: string }[]
    | (() => Response),
  posthog: () => Response | Promise<Response>,
  fn: (asked: { posthog: string[]; reads: number; writes: unknown[] }) => Promise<void>,
) {
  return withKey(async () => {
    const previous = [Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')]
    Deno.env.set('SUPABASE_URL', 'http://store.test')
    Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service')
    clearPromptCache()
    const asked = { posthog: [] as string[], reads: 0, writes: [] as unknown[] }
    globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      if (url.startsWith('http://store.test/rest/v1/hosted_prompt_cache')) {
        if (init?.method === 'POST') {
          asked.writes.push(JSON.parse(String(init.body)))
          return Promise.resolve(new Response(null, { status: 201 }))
        }
        asked.reads++
        return Promise.resolve(
          typeof rows === 'function' ? rows() : new Response(JSON.stringify(rows), { status: 200 }),
        )
      }
      asked.posthog.push(decodeURIComponent(url.match(/llm_prompts\/name\/([^/]+)\//)?.[1] ?? ''))
      return Promise.resolve(posthog())
    }) as typeof fetch
    try {
      await fn(asked)
    } finally {
      const [url, key] = previous
      if (url === undefined) Deno.env.delete('SUPABASE_URL')
      else Deno.env.set('SUPABASE_URL', url)
      if (key === undefined) Deno.env.delete('SUPABASE_SERVICE_ROLE_KEY')
      else Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', key)
    }
  })
}

/** Lets background work (`EdgeRuntime.waitUntil` in production) run to the end. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

Deno.test(
  'a new isolate takes a fresh prompt from the store without asking PostHog',
  withStore(
    [
      {
        name: 'analyse-photo',
        version: 7,
        template: 'stored',
        fetched_at: new Date().toISOString(),
      },
    ],
    () => hosted('never', 1),
    async (asked) => {
      const system = hostedSystem({ name: 'analyse-photo', bundled: 'code' })
      const first = await resolveSystem(system)
      await resolveSystem(hostedSystem({ name: 'pick-candidate', bundled: 'code' }))
      assertEquals(first.text, 'stored')
      assertEquals(first.prompts, [{ name: 'analyse-photo', version: 7, source: 'posthog' }])
      // One read of the table per isolate, whatever is asked of it.
      assertEquals(asked.reads, 1)
      assertEquals(asked.posthog, ['pick-candidate'])
    },
  ),
)

Deno.test(
  'a stale stored prompt goes out at once, and PostHog is asked behind it',
  withStore(
    [{ name: 'describe-meal', version: 2, template: 'old', fetched_at: '2026-01-01T00:00:00Z' }],
    () => hosted('new', 3),
    async (asked) => {
      const system = hostedSystem({ name: 'describe-meal', bundled: 'code' })
      const now = Date.now()
      assertEquals((await resolveSystem(system, now)).text, 'old')
      await settle()
      assertEquals(asked.posthog, ['describe-meal'])
      assertEquals(asked.writes.length, 1)
      assertEquals((asked.writes[0] as { version: number }).version, 3)
      // The next call has the new version, and PostHog is not asked again.
      const next = await resolveSystem(system, now + 1_000)
      assertEquals(next.text, 'new')
      assertEquals(next.prompts[0].version, 3)
      assertEquals(asked.posthog.length, 1)
    },
  ),
)

Deno.test(
  'a store that failed to answer is read again a minute later, not for the life of the isolate',
  (() => {
    let status = 503
    const stored = [
      {
        name: 'analyse-photo',
        version: 9,
        template: 'stored',
        fetched_at: new Date().toISOString(),
      },
    ]
    return withStore(
      () =>
        status === 200
          ? new Response(JSON.stringify(stored), { status })
          : new Response('down', { status }),
      () => hosted('fetched', 1),
      async (asked) => {
        const now = Date.now()
        const pick = hostedSystem({ name: 'pick-candidate', bundled: 'code' })
        await resolveSystem(pick, now)
        await resolveSystem(hostedSystem({ name: 'describe-meal', bundled: 'code' }), now + 1_000)
        // Not hammered while it is down.
        assertEquals(asked.reads, 1)
        status = 200
        const later = await resolveSystem(
          hostedSystem({ name: 'analyse-photo', bundled: 'code' }),
          now + 61_000,
        )
        assertEquals(asked.reads, 2)
        assertEquals(later.text, 'stored')
        assertEquals(asked.posthog.includes('analyse-photo'), false)
      },
    )
  })(),
)

Deno.test(
  'a prompt fetched with nothing stored is written back for the next isolate',
  withStore(
    [],
    () => hosted('fetched', 4),
    async (asked) => {
      const { text } = await resolveSystem(
        hostedSystem({ name: 'estimate-nutrition', bundled: 'code' }),
      )
      assertEquals(text, 'fetched')
      await settle()
      assertEquals(asked.writes.length, 1)
      const written = asked.writes[0] as { name: string; version: number; template: string }
      assertEquals(
        [written.name, written.version, written.template],
        ['estimate-nutrition', 4, 'fetched'],
      )
    },
  ),
)

Deno.test('a generation names its prompt and version', () => {
  const base = {
    span: 'analyse_photo' as const,
    model: 'anthropic/claude-haiku-5.5',
    startedAt: 0,
    endedAt: 1,
    maxTokens: 2400,
    attempt: 0,
  }
  const one = generationEvent({ distinctId: 'u', feature: 'scan-meal' }, 't', {
    ...base,
    prompts: [{ name: 'analyse-photo', version: 3, source: 'posthog' }],
  }).properties
  assertEquals(one.$ai_prompt_name, 'analyse-photo')
  assertEquals(one.$ai_prompt_version, 3)
  assertEquals(one.prompt_source, 'posthog')
  assertEquals(one.prompt_parts, undefined)
  assertEquals(one.prompt_fallback, undefined)

  const two = generationEvent({ distinctId: 'u', feature: 'scan-meal' }, 't', {
    ...base,
    prompts: [
      { name: 'analyse-photo', version: 3, source: 'posthog' },
      { name: 'analyse-photo-note', version: null, source: 'bundled', fallback: 'not_found' },
    ],
  }).properties
  assertEquals(two.prompt_source, 'mixed')
  assertEquals(two.prompt_parts, 'analyse-photo@3+analyse-photo-note@bundled')
  assertEquals(two.prompt_fallback, 'not_found')

  const code = generationEvent({ distinctId: 'u', feature: 'scan-meal' }, 't', {
    ...base,
    prompts: [{ name: 'analyse-photo', version: null, source: 'bundled', fallback: 'no_key' }],
  }).properties
  assertEquals(code.prompt_source, 'bundled')
  assertEquals(code.prompt_fallback, 'no_key')
})

Deno.test(
  'a failure with nothing cached is not retried for a minute',
  withKey(async () => {
    const asked = fakePostHog(() => new Response('', { status: 404 }))
    const system = hostedSystem({ name: 'describe-recipe', bundled: 'code' })
    assertEquals((await resolveSystem(system, 0)).text, 'code')
    assertEquals((await resolveSystem(system, 59_000)).text, 'code')
    assertEquals(asked.length, 1)
    await resolveSystem(system, 61_000)
    assertEquals(asked.length, 2)
  }),
)

Deno.test(
  'calls that start together share one fetch',
  withKey(async () => {
    const asked = fakePostHog(() => hosted('shared', 1))
    const system = hostedSystem({ name: 'pick-candidate', bundled: 'code' })
    const answers = await Promise.all([resolveSystem(system), resolveSystem(system)])
    assertEquals(
      answers.map((a) => a.text),
      ['shared', 'shared'],
    )
    assertEquals(asked.length, 1)
  }),
)

Deno.test(
  'an answer with no version is not used',
  withKey(async () => {
    fakePostHog(() => new Response(JSON.stringify({ prompt: 'no version' }), { status: 200 }))
    const { text, prompts } = await resolveSystem(
      hostedSystem({ name: 'describe-recipe', bundled: 'code' }),
    )
    assertEquals(text, 'code')
    assertEquals(prompts[0].source, 'bundled')
  }),
)

/**
 * `chatJSON` against a stubbed PostHog and OpenRouter: the system message
 * OpenRouter received, and the generation the meter saw.
 */
async function sendThroughChat(span: AiSpan, posthog: (() => Response) | null) {
  const previousFetch = globalThis.fetch
  const previousKey = Deno.env.get('OPENROUTER_API_KEY')
  Deno.env.set('OPENROUTER_API_KEY', 'test-key')
  if (posthog) Deno.env.set('POSTHOG_PROMPTS_API_KEY', 'phx_test')
  else Deno.env.delete('POSTHOG_PROMPTS_API_KEY')
  clearPromptCache()
  const bodies: Array<{ messages: Array<{ role: string; content: unknown }> }> = []
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.includes('posthog.com')) {
      if (!posthog) throw new Error('PostHog asked with no key')
      return Promise.resolve(posthog())
    }
    bodies.push(JSON.parse(String(init?.body)))
    return Promise.resolve(
      Response.json({
        choices: [
          {
            message: { content: '{"items":[{"name":"Rice"}],"ingredients":[]}' },
            finish_reason: 'stop',
          },
        ],
      }),
    )
  }) as typeof fetch
  const generations: Generation[] = []
  const meter: Meter = {
    record() {},
    spent: () => generations.length,
    observe: (generation) => void generations.push(generation),
  }
  try {
    await chatJSON(meter, span, [
      { role: 'system', content: hostedSystem({ name: 'describe-meal', bundled: 'Code copy.' }) },
      { role: 'user', content: 'x' },
    ])
  } finally {
    globalThis.fetch = previousFetch
    if (previousKey === undefined) Deno.env.delete('OPENROUTER_API_KEY')
    else Deno.env.set('OPENROUTER_API_KEY', previousKey)
    Deno.env.delete('POSTHOG_PROMPTS_API_KEY')
    clearPromptCache()
  }
  const system = bodies[0].messages[0]
  // A cached span sends the system prompt as one cache-marked text block.
  const text = Array.isArray(system.content)
    ? (system.content[0] as { text: string }).text
    : (system.content as string)
  return { role: system.role, text, generation: generations[0] }
}

// The failure this guards: a hosted system that reached OpenRouter unresolved
// would be refused by both models, and every call in production would fail.
Deno.test('chatJSON sends the resolved text, cached or not, and records the version', async () => {
  for (const span of ['describe_meal', 'describe_recipe'] as const) {
    const fromCode = await sendThroughChat(span, null)
    assertEquals(fromCode.role, 'system')
    assert(fromCode.text.startsWith('Code copy.'), fromCode.text)
    assertEquals(fromCode.generation.prompts?.[0].source, 'bundled')
    assertEquals(fromCode.generation.prompts?.[0].fallback, 'no_key')

    const fromPostHog = await sendThroughChat(span, () => hosted('Hosted copy.', 2))
    assert(fromPostHog.text.startsWith('Hosted copy.'), fromPostHog.text)
    assert(!fromPostHog.text.includes('hostedSystem'))
    assertEquals(fromPostHog.generation.prompts?.[0].version, 2)
  }
})
