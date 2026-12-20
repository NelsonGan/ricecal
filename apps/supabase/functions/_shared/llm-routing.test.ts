import { assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1'
import type { Meter } from './entitlement.ts'
import {
  answerShape,
  chatJSON,
  completeJpeg,
  FALLBACK_ROUTE,
  type ModelRoute,
  PRIMARY_ROUTE,
  parseAnswer,
  photoBase64,
  photoDataUrl,
  requestBody,
  routeFor,
} from './llm.ts'
import type { AiSpan, Generation } from './posthog.ts'

type Sent = { model: string; provider?: unknown; temperature?: number }

/**
 * Runs `chatJSON` against a stubbed OpenRouter that answers each request with
 * the next response in `answers`, and hands back every body that was sent and
 * every generation the meter was told about.
 */
async function withAnswers(
  answers: Array<() => Response>,
  span: AiSpan = 'estimate_nutrition',
): Promise<{
  result: unknown
  sent: Sent[]
  generations: Generation[]
}> {
  const previousFetch = globalThis.fetch
  const previousKey = Deno.env.get('OPENROUTER_API_KEY')
  Deno.env.set('OPENROUTER_API_KEY', 'test-key')
  const sent: Sent[] = []
  globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)))
    const next = answers.shift()
    if (!next) throw new Error('more requests than answers')
    return Promise.resolve(next())
  }) as typeof fetch
  const generations: Generation[] = []
  const meter: Meter = {
    record() {},
    spent: () => generations.length,
    observe: (generation) => void generations.push(generation),
  }
  try {
    const result = await chatJSON(meter, span, [{ role: 'user', content: 'x' }])
    return { result, sent, generations }
  } finally {
    globalThis.fetch = previousFetch
    if (previousKey === undefined) Deno.env.delete('OPENROUTER_API_KEY')
    else Deno.env.set('OPENROUTER_API_KEY', previousKey)
  }
}

const answer = (content: string, usage?: unknown) => () =>
  Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }], usage })
const failure = (status: number) => () => new Response('nope', { status })

Deno.test('Ember has space for reasoning even on small calls, Haiku prefers Anthropic', () => {
  assertEquals(PRIMARY_ROUTE?.model, 'meta/muse-ember-1.1')
  const body = requestBody(PRIMARY_ROUTE as ModelRoute, [], 200, 'pick_candidate')
  assertEquals(body.reasoning, { effort: 'minimal', exclude: true })
  assertEquals(body.max_tokens, 1224)
  assertEquals(FALLBACK_ROUTE.model, 'anthropic/claude-haiku-5.5')
  assertEquals(FALLBACK_ROUTE.provider, { order: ['anthropic'], allow_fallbacks: true })
  assertEquals(FALLBACK_ROUTE.temperature, undefined)
  assertEquals(requestBody(FALLBACK_ROUTE, [], 200).max_tokens, 200)
})

Deno.test('a primary that answers is the only request made', async () => {
  const { result, sent } = await withAnswers([answer('{"kcal":1}', { is_byok: true })])
  assertEquals(result, { kcal: 1 })
  assertEquals(sent.length, 1)
  assertEquals(sent[0].model, PRIMARY_ROUTE?.model)
  assertEquals(sent[0].provider, undefined)
  assertEquals(sent[0].temperature, 0.2)
})

for (const [label, first] of [
  ['a nutrition estimate missing macros from the', answer('{"kcal":500}')],
  ['a refused', failure(401)],
  ['a rate limited', failure(429)],
  ['an unparseable', answer('not json')],
  ['an empty', answer('')],
  ['an empty object from the', answer('{}')],
  ['an unrelated answer from the', answer('{"items":[]}')],
  ['an array from the', answer('[]')],
  [
    'an interrupted',
    () =>
      Response.json({ choices: [{ message: { content: '{"kcal":1}' }, finish_reason: 'error' }] }),
  ],
  [
    'a truncated',
    () =>
      Response.json({
        choices: [{ message: { content: '{"kcal":1}' }, finish_reason: 'length' }],
      }),
  ],
] as const) {
  Deno.test(`${label} primary goes to Haiku with the Anthropic preference`, async () => {
    const { result, sent, generations } = await withAnswers([first, answer('{"kcal":2}')])
    assertEquals(result, { kcal: 2 })
    assertEquals(
      generations.map((g) => g.isBackupModel),
      [false, true],
    )
    assertEquals(
      sent.map((body) => body.model),
      [PRIMARY_ROUTE?.model, FALLBACK_ROUTE.model],
    )
    assertEquals(sent[1].provider, { order: ['anthropic'], allow_fallbacks: true })
    assertEquals(sent[1].temperature, undefined)
    assertEquals(
      generations.map((g) => g.maxTokens),
      [3024, 2000],
    )
  })
}

Deno.test('the fallback keeps its one retry for a transient failure', async () => {
  const { result, sent, generations } = await withAnswers([
    failure(500),
    failure(503),
    answer('{"kcal":3}'),
  ])
  assertEquals(result, { kcal: 3 })
  // A fallback and its retry are both the backup, told apart by `attempt`.
  assertEquals(
    generations.map((g) => [g.attempt, g.isBackupModel]),
    [
      [0, false],
      [1, true],
      [2, true],
    ],
  )
  assertEquals(
    sent.map((body) => body.model),
    [PRIMARY_ROUTE?.model, FALLBACK_ROUTE.model, FALLBACK_ROUTE.model],
  )
})

Deno.test('any Anthropic model prefers our key, whichever route it is on', () => {
  assertEquals(routeFor('anthropic/claude-sonnet-5.5', 0.2), {
    model: 'anthropic/claude-sonnet-5.5',
    provider: { order: ['anthropic'], allow_fallbacks: true },
    instruction: FALLBACK_ROUTE.instruction,
  })
  assertEquals(routeFor('qwen/qwen3.7-flash', 0.2), {
    model: 'qwen/qwen3.7-flash',
    temperature: 0.2,
  })
})

Deno.test('both routes ask for JSON but only Haiku receives Anthropic cache markers', () => {
  const messages = [
    { role: 'system', content: 'Prompt.' },
    { role: 'user', content: 'x' },
  ]
  const before = structuredClone(messages)
  const primary = requestBody(PRIMARY_ROUTE as ModelRoute, messages, 100, 'describe_meal')
  const fallback = requestBody(FALLBACK_ROUTE, messages, 100, 'describe_meal')
  const text = `Prompt.\n\n${FALLBACK_ROUTE.instruction}`
  assertEquals(primary.messages, [{ role: 'system', content: text }, messages[1]])
  assertEquals(fallback.messages, [
    {
      role: 'system',
      content: [{ type: 'text', text, cache_control: { type: 'ephemeral', ttl: '1h' } }],
    },
    messages[1],
  ])
  assertEquals(
    requestBody(FALLBACK_ROUTE, messages, 100, 'pick_candidate').messages,
    primary.messages,
  )
  assertEquals(messages, before)
})

Deno.test('Ember gets only the extra rules for the feature that asked', () => {
  const messages = [{ role: 'system', content: 'From PostHog.' }]
  for (const [span, rule] of [
    ['describe_recipe', '120 characters'],
    ['interpret_instruction', 'Replace only that ingredient'],
    ['suggest_meals', 'Check each icon'],
  ] as const) {
    const prompt = (route: ModelRoute) =>
      JSON.stringify(requestBody(route, messages, 200, span).messages)
    assertEquals(prompt(PRIMARY_ROUTE as ModelRoute).includes(rule), true)
    assertEquals(prompt(FALLBACK_ROUTE).includes(rule), false)
    assertEquals(prompt(PRIMARY_ROUTE as ModelRoute).includes('From PostHog.'), true)
  }
})

Deno.test('the JSON is found after a paragraph of working, or inside a fence', () => {
  assertEquals(parseAnswer('{"a":1}'), { a: 1 })
  assertEquals(parseAnswer('[1,2]'), [1, 2])
  assertEquals(parseAnswer('```json\n{"a":2}\n```'), { a: 2 })
  assertEquals(parseAnswer('The photo shows rice.\n\n```json\n{"a":3}\n```\n\nSumming...'), {
    a: 3,
  })
  assertEquals(parseAnswer('Working it out first.\n{"a":4}'), { a: 4 })
  assertThrows(() => parseAnswer('Estimating each component:\n- rice 200 g'), SyntaxError)
  assertThrows(() => parseAnswer('Totals:\n\n{"kc'), SyntaxError)
})

Deno.test('a stray quote inside a key is taken out, and nothing else is', () => {
  // One quote too many before a key, and one in the middle of a key.
  assertEquals(parseAnswer('{"name":"nasi lemak",""count":1,"grams":200}'), {
    name: 'nasi lemak',
    count: 1,
    grams: 200,
  })
  assertEquals(parseAnswer('{"items":[{"name":"roti","kc"al_low":300,"kcal_high":400}]}'), {
    items: [{ name: 'roti', kcal_low: 300, kcal_high: 400 }],
  })
  // In indented JSON a stray quote in the spaces opens a blank key; that one goes.
  assertEquals(parseAnswer('{\n"  "items": [\n    {\n "     "name": "roti"\n    }\n  ]\n}'), {
    items: [{ name: 'roti' }],
  })
  // A repair that would leave a key other than a plain name is not made, since
  // valid JSON with the wrong key reads as an empty meal instead of a fallback.
  assertThrows(() => parseAnswer('{"name":"x", "Nasi "lemak": 1}'), SyntaxError)
  assertThrows(() => parseAnswer('{"a":1,"b"c "d":2}'), SyntaxError)
  // Inside a fence or after a paragraph, as Haiku answers.
  assertEquals(parseAnswer('Here it is:\n```json\n{""a":1, ""b":2}\n```'), { a: 1, b: 2 })
  // The caller hears how many quotes came out, and nothing when none did.
  const heard: number[] = []
  parseAnswer('{""a":1,""b":2}', (n) => heard.push(n))
  parseAnswer('{"a":1}', (n) => heard.push(n))
  assertEquals(heard, [2])
  // A quote inside a value is a different fault, and is left to fail as before.
  assertThrows(() => parseAnswer('{"name":"teh "tarik"","kcal":120}'), SyntaxError)
  // So is an answer that is still broken after the quote comes out.
  assertThrows(() => parseAnswer('{"a"b c:1}'), SyntaxError)
  // And one with more stray quotes than any near-JSON answer has.
  assertThrows(() => parseAnswer('{""a":1,""b":2,""c":3,""d":4}'), SyntaxError)
  // What is thrown is the error in what the model wrote, not in a repair.
  const error = assertThrows(() => parseAnswer('{"a"b c:1}'), SyntaxError)
  assertEquals(error.message.includes("Expected ':' after property name"), true)
  assertEquals(error.message.includes('position 4'), true)
})

Deno.test('a key that lost its closing quote gets it back, and nothing else is', () => {
  // What Haiku writes: the parser reads `grams: 30, ` as the key, up to the
  // quote that opens the next one, and stops on that key's first letter.
  const whole = {
    items: [{ name: 'nasi lemak', components: [{ name: 'sambal', grams: 30, kcal: 60 }] }],
  }
  assertEquals(
    parseAnswer(
      '{"items":[{"name":"nasi lemak","components":[{"name":"sambal","grams:30,"kcal":60}]}]}',
    ),
    whole,
  )
  // With spaces, and before a string value rather than a number.
  assertEquals(
    parseAnswer(
      '{"items": [{"name": "nasi lemak", "components": [{"name: "sambal", "grams": 30, "kcal": 60}]}]}',
    ),
    whole,
  )
  // The last key in an object, so what it swallowed ends in braces.
  assertEquals(parseAnswer('{"a": {"fat_g: 4}, "b": 1}'), { a: { fat_g: 4 }, b: 1 })
  // The caller hears it as a repair, the same as a stray quote.
  const heard: number[] = []
  parseAnswer('{"name: "roti", "kcal": 300}', (n) => heard.push(n))
  assertEquals(heard, [1])
  // A key that is not a plain name is left to fail, as is one with no colon after it.
  assertThrows(() => parseAnswer('{"Nasi lemak: 1, "kcal": 300}'), SyntaxError)
  assertThrows(() => parseAnswer('{"name "roti", "kcal": 300}'), SyntaxError)
  // A quote escaped inside a key is part of the key, not where it starts, so
  // neither repair may measure from it and pass `no"te` as a plain name.
  assertThrows(() => parseAnswer('{"no\\"te: 1, "kcal": 2}'), SyntaxError)
  assertThrows(() => parseAnswer('{"a\\"b"c": 1}'), SyntaxError)
})

Deno.test('a key the model started twice loses the false start', () => {
  // Every Haiku failure after #269 shipped logged `key-end=none`: the key the
  // parser stopped after held no name at all. A fuzz of short repeats finds the
  // model writing a separator twice, which opens a key of punctuation that ends
  // on the quote of the real one.
  const whole = { scene: 'composite', items: [{ name: 'roti', grams: 200, kcal: 340 }] }
  for (const answer of [
    '{"scene": "composite", ", "items": [{"name": "roti", "grams": 200, "kcal": 340}]}',
    '{"scene":"composite",","items":[{"name":"roti","grams":200,"kcal":340}]}',
    '{"scene": "composite", "items": [{"name": "roti", "grams": 200, "0, "kcal": 340}]}',
    '{"scene":"composite","items":[{"[{"name":"roti","grams":200,"kcal":340}]}',
    '{"scene":"composite","items":[{":[{"name":"roti","grams":200,"kcal":340}]}',
  ]) {
    assertEquals(parseAnswer(answer), whole, answer)
  }
  // The caller hears it as its own repair.
  const heard: string[] = []
  parseAnswer('{"scene": "composite", ", "items": []}', (n, via) => heard.push(`${n} ${via}`))
  assertEquals(heard, ['1 restarted'])
  // A false start with a letter in it may be data, so it is left to fail.
  assertThrows(() => parseAnswer('{"name": "roti", "x, "kcal": 340}'), SyntaxError)
  assertThrows(() => parseAnswer('{"name": "roti", "2 pcs, "kcal": 340}'), SyntaxError)
  // So is one followed by something other than a plain key and its colon.
  assertThrows(() => parseAnswer('{"name": "roti", ", "kcal" 340}'), SyntaxError)
  assertThrows(() => parseAnswer('{"name": "roti", ", "Kcal value": 340}'), SyntaxError)
})

Deno.test('a key closed with something other than its quote gets the quote', () => {
  // A closing quote written as punctuation also gives the logged shape, but
  // the production answer is private, so this remains a candidate cause.
  const whole = {
    items: [{ name: 'nasi lemak', components: [{ name: 'sambal', grams: 30, kcal: 60 }] }],
  }
  for (const close of ["'", '`', '‘', '’', '”', '“', ',', ';', ':']) {
    assertEquals(
      parseAnswer(
        `{"items":[{"name":"nasi lemak","components":[{"name":"sambal","grams${close}:30,"kcal":60}]}]}`,
      ),
      whole,
      `close written as ${close}`,
    )
  }
  // Before a string value, indented, as Haiku answers.
  assertEquals(parseAnswer('{\n  "name”: "roti",\n  "kcal": 300\n}'), { name: 'roti', kcal: 300 })
  // The caller hears which repair it was, so a night's logs say which fault it is.
  const heard: string[] = []
  parseAnswer('{"name\': "roti", "kcal": 300}', (n, via) => heard.push(`${n} ${via}`))
  parseAnswer('{"name: "roti", ""kcal": 300}', (n, via) => heard.push(`${n} ${via}`))
  assertEquals(heard, ['1 replaced', '2 inserted,stray'])
  // An escaped close is left: `"gram\":` is the same text with a letter lost,
  // and taking the backslash out would make a key named `gram`.
  assertThrows(() => parseAnswer('{"name\\": "roti", "kcal": 300}'), SyntaxError)
  // What failed says which fault it was, by class and never by the key.
  const shape = (s: string) => answerShape(s).match(/key-end=(\S+)/)?.[1]
  assertEquals(shape('{"name\\": "roti", "kcal": 300}'), 'backslash')
  assertEquals(shape('{"name}: "roti", "kcal": 300}'), '}')
  // A key that closed and then had no colon.
  assertEquals(shape('{"name"roti", "kcal": 300}'), 'end')
  assertEquals(shape('{"Nasi lemak: 1, "kcal": 300}'), 'space')
  assertEquals(shape('{"2 pieces: 1, "kcal": 300}'), 'none')
  assertEquals(shape('{"name":"teh "tarik"","kcal":120}'), 'n/a')
  // Only one stand-in, and only straight before the colon.
  assertThrows(() => parseAnswer('{"name\'\': "roti", "kcal": 300}'), SyntaxError)
  assertThrows(() => parseAnswer('{"name\' x: "roti", "kcal": 300}'), SyntaxError)
  // A brace or bracket is not a quote someone mistyped.
  assertThrows(() => parseAnswer('{"name}: "roti", "kcal": 300}'), SyntaxError)
  // Nor is a missing colon: `"name"roti"` has a key and no colon, and is left.
  assertThrows(() => parseAnswer('{"name"roti", "kcal": 300}'), SyntaxError)
})

Deno.test('the three-key ceiling includes every repair kind and reports only a complete repair', () => {
  const heard: string[] = []
  const report = (keys: number, via: string[]) => heard.push(`${keys} ${via}`)
  assertEquals(parseAnswer('{"name\': "roti", "kcal: 300, ""count": 1}', report), {
    name: 'roti',
    kcal: 300,
    count: 1,
  })
  assertEquals(heard, ['3 replaced,inserted,stray'])
  heard.length = 0
  assertThrows(
    () => parseAnswer('{"name\': "roti", "kcal: 300, ""count": 1, "grams”: 120}', report),
    SyntaxError,
  )
  assertEquals(heard, [])
})

Deno.test('a replaced closing quote saves the fallback call and logs no meal content', async () => {
  const warn = console.warn
  const lines: string[] = []
  console.warn = (...args: unknown[]) => void lines.push(args.map(String).join(' '))
  try {
    const repaired = await withAnswers([
      answer('{"name”: "roti canai", "kcal": 300, "carbs_g": 40, "protein_g": 5, "fat_g": 13}'),
    ])
    assertEquals(repaired.result, {
      name: 'roti canai',
      kcal: 300,
      carbs_g: 40,
      protein_g: 5,
      fat_g: 13,
    })
    assertEquals(repaired.sent.length, 1)
    assertEquals(
      lines.some((line) => line.includes('answer repaired (keys=1 via=replaced)')),
      true,
    )
    // An unsafe repair still asks the fallback rather than keeping a partial answer.
    const refused = await withAnswers([
      answer('{"name\\": "roti canai", "kcal": 300}'),
      answer('{"kcal": 5}'),
    ])
    assertEquals(refused.result, { kcal: 5 })
    assertEquals(refused.sent.length, 2)
    assertEquals(
      lines.some((line) => /roti|canai/.test(line)),
      false,
    )
  } finally {
    console.warn = warn
  }
})

Deno.test('an unreadable answer is described by its shape, never by its words', () => {
  // A second object after the first: what a parser fix would cover.
  const twice = answerShape('{"name":"nasi lemak"}\n\nCorrected:\n{"name":"nasi lemak ayam"}')
  assertEquals(twice.includes('objects=2'), true)
  assertEquals(twice.includes('error=after-json'), true)
  // A quote the model forgot to escape: what a prompt fix would cover.
  const quote = answerShape('{"name":"teh "tarik"","kcal":120}')
  assertEquals(quote.includes('objects=1'), true)
  assertEquals(quote.includes('error=expected-comma'), true)
  assertEquals(quote.includes('at-char=letter'), true)
  // The position counts from the start of the answer, past any paragraph.
  const late = answerShape('Here:\n{"name":"teh "tarik"","kcal":120}')
  assertEquals(late.includes('before=6'), true)
  assertEquals(late.includes('at=20 at-char=letter'), true)
  // V8 gives these no position, so the character's class tells them apart.
  const comma = answerShape('{"items":["roti canai",],"kcal":300}')
  assertEquals(comma.includes('error=unexpected-token at=-1 at-char=]'), true)
  const bare = answerShape('{"name":"roti canai","kcal":NaN}')
  assertEquals(bare.includes('error=unexpected-token at=-1 at-char=letter'), true)
  // A key that closed on a stray quote, which the parser now repairs.
  const key = answerShape('{"a"b c:1}')
  assertEquals(key.includes('error=expected-colon at=4 at-char=letter prev-char="'), true)
  // Cut off part way, with nothing closing it, inside the string that opens at 18.
  const cut = answerShape('{"items":[{"name":"roti')
  assertEquals(cut.includes('unclosed=2'), true)
  assertEquals(cut.includes('stuck=18'), true)
  // Errors V8 positions but that used to read as `other`.
  const badEscape = answerShape('{"name":"roti \\a canai","kcal":300}')
  assertEquals(
    badEscape.includes('error=bad-escape at=15 at-char=letter prev-char=backslash'),
    true,
  )
  const minus = answerShape('{"name":"roti canai","kcal":-x}')
  assertEquals(minus.includes('error=bad-number'), true)
  assertEquals(answerShape('{"kcal":1.x}').includes('error=bad-number'), true)
  assertEquals(answerShape('{"kcal":1ex}').includes('error=bad-number'), true)
  assertEquals(answerShape('{"name":"\\u00zz"}').includes('error=bad-unicode'), true)
  // A balanced answer has no string left open.
  assertEquals(badEscape.includes('stuck=-1'), true)
  for (const shape of [twice, quote, late, comma, bare, cut, badEscape, minus]) {
    assertEquals(/nasi|lemak|teh|tarik|ayam|roti|canai|kcal|name|Corrected|NaN/i.test(shape), false)
  }
})

Deno.test('an unparseable primary answer logs its shape before the fallback', async () => {
  const warn = console.warn
  const lines: string[] = []
  console.warn = (...args: unknown[]) => void lines.push(args.map(String).join(' '))
  try {
    const { result } = await withAnswers([
      answer('{"name":"char kuey teow"} {"name":"char kuey teow"}'),
      answer('{"kcal":5}'),
    ])
    assertEquals(result, { kcal: 5 })
  } finally {
    console.warn = warn
  }
  const shape = lines.find((line) => line.includes('answer did not parse'))
  assertEquals(shape?.includes('objects=2'), true)
  assertEquals(
    lines.some((line) => /kuey|teow/.test(line)),
    false,
  )
})

Deno.test('only Haiku caches frequent calls, even after Ember fails', async () => {
  const system = (sent: Sent) =>
    (sent as unknown as { messages: Array<{ content: unknown }> }).messages[0].content
  const frequent = await withAnswers([failure(500), answer('{"no_food":true}')], 'analyse_photo')
  assertEquals(typeof system(frequent.sent[0]), 'string')
  assertEquals(Array.isArray(system(frequent.sent[1])), true)
  const rare = await withAnswers([failure(500), answer('{"ingredients":[]}')], 'describe_recipe')
  assertEquals(typeof system(rare.sent[1]), 'string')
})

Deno.test('invalid labels and empty meal rows fail over, an explicit no-food verdict stands', async () => {
  for (const invalid of ['{"nutrition_label":{"kcal":true}}', '{"items":[{}]}', '{"items":[]}']) {
    const result = await withAnswers([answer(invalid), answer('{"no_food":true}')], 'analyse_photo')
    assertEquals(result.sent.length, 2)
    assertEquals(result.result, { no_food: true })
  }
})

Deno.test('provider parse errors cannot quote the answer in caller logs', async () => {
  const error = await assertRejects(
    () => withAnswers([failure(500), () => new Response('Private diary')]),
    SyntaxError,
  )
  assertEquals(error.message, 'model answer was not valid JSON')
})

Deno.test('a missing moderation verdict goes to Haiku, an explicit rejection stands', async () => {
  const result = await withAnswers(
    [answer('{"approved":"yes"}'), answer('{"approved":false}')],
    'moderate_submission',
  )
  assertEquals(result.sent.length, 2)
  assertEquals(result.result, { approved: false })
  const rejected = await withAnswers([answer('{"approved":false}')], 'moderate_submission')
  assertEquals(rejected.sent.length, 1)
})

Deno.test('a photo is sent as what it is, not as whatever JPEG would be', () => {
  const head = (bytes: number[]) => btoa(String.fromCharCode(...bytes, 0, 0, 0, 0))
  const type = (b64: string) => photoDataUrl(b64).slice(5, photoDataUrl(b64).indexOf(';'))
  assertEquals(type(head([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assertEquals(type(head([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png')
  assertEquals(
    type(head([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])),
    'image/webp',
  )
  assertEquals(type(head([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), 'image/gif')
  // Bytes it cannot place keep the type they were stored with.
  assertEquals(photoDataUrl('AAAA', 'image/heic'), 'data:image/heic;base64,AAAA')
  assertEquals(
    photoDataUrl(head([0xff, 0xd8, 0xff, 0xe0]), 'image/png').slice(0, 15),
    'data:image/jpeg',
  )
})

Deno.test('a credit-funded answer keeps the primary available for the next call', async () => {
  const billed = await withAnswers([answer('{"kcal":4}', { is_byok: false })])
  assertEquals(billed.result, { kcal: 4 })
  assertEquals(billed.generations[0].usage?.is_byok, false)
  assertEquals(billed.generations[0].isBackupModel, false)
  const next = await withAnswers([answer('{"kcal":5}', { is_byok: true })])
  assertEquals(next.result, { kcal: 5 })
  assertEquals(
    next.sent.map((body) => body.model),
    [PRIMARY_ROUTE?.model],
  )
  assertEquals(next.generations[0].isBackupModel, false)
})

Deno.test('a clipped JPEG gets its end marker back, and nothing else is touched', () => {
  const jpeg = (...tail: number[]) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, ...tail])
  // The app cut one byte (the D9) or two (FF D9) off the end.
  assertEquals([...completeJpeg(jpeg(0xff))].slice(-2), [0xff, 0xd9])
  assertEquals([...completeJpeg(jpeg(4))].slice(-3), [4, 0xff, 0xd9])
  const whole = jpeg(0xff, 0xd9)
  assertEquals(completeJpeg(whole), whole)
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assertEquals(completeJpeg(png), png)
  assertEquals(atob(photoBase64(jpeg(0xff))).slice(-2), '\xff\xd9')
})

// Reasoning tokens come out of `max_tokens`, so a model that thinks past the
// ceiling answers `finish_reason: length` with an empty body. This default has
// been removed twice; only a route that names its own `reasoning` may differ.
Deno.test('routes without a reasoning setting turn reasoning off', () => {
  for (const route of [PRIMARY_ROUTE as ModelRoute, FALLBACK_ROUTE]) {
    if (route.reasoning) continue
    assertEquals(requestBody(route, [{ role: 'user', content: 'hi' }], 100).reasoning, {
      enabled: false,
    })
  }
})
