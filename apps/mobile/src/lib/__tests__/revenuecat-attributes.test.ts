import { deliverRevenueAttributes } from '../revenuecat-attributes'

it('uploads the real identifiers with the public SDK key and encoded account path', async () => {
  const request = jest.fn().mockResolvedValue({ status: 200 })
  expect(
    await deliverRevenueAttributes(
      'public-key',
      'account/id',
      {
        $firebaseAppInstanceId: 'firebase-installation',
        $posthogUserId: 'account/id',
      },
      request,
    ),
  ).toBe(true)
  const [url, options] = request.mock.calls[0]
  expect(url).toBe('https://api.revenuecat.com/v1/subscribers/account%2Fid/attributes')
  expect(options.headers.Authorization).toBe('Bearer public-key')
  expect(JSON.parse(options.body).attributes.$firebaseAppInstanceId.value).toBe(
    'firebase-installation',
  )
})

it.each([400, 401, 429, 500])('does not acknowledge an HTTP %s', async (status) => {
  expect(
    await deliverRevenueAttributes('key', 'user', {}, jest.fn().mockResolvedValue({ status })),
  ).toBe(false)
})

it('bounds even a transport that ignores abort', async () => {
  jest.useFakeTimers()
  const request = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(
    () => new Promise<Response>(() => {}),
  )
  const delivery = deliverRevenueAttributes('key', 'user', {}, request, 50)
  await jest.advanceTimersByTimeAsync(50)
  expect(await delivery).toBe(false)
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true)
  jest.useRealTimers()
})

const answer = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ status, json: async () => body })

it('sends null to delete an attribute', async () => {
  const request = jest.fn().mockResolvedValue({ status: 200 })
  await deliverRevenueAttributes('key', 'user', { $fbAnonId: null }, request)
  expect(JSON.parse(request.mock.calls[0][1].body).attributes.$fbAnonId.value).toBeNull()
})

it("counts RevenueCat's write-once refusal of $fbAnonId as delivered", async () => {
  const request = answer(400, {
    attribute_errors: [{ code: 8215, key_name: '$fbAnonId', message: 'already set' }],
  })
  expect(await deliverRevenueAttributes('key', 'user', { $fbAnonId: 'XZ' }, request)).toBe(true)
})

it.each([
  ['another key', { attribute_errors: [{ code: 8215, key_name: '$posthogUserId' }] }],
  ['another code', { attribute_errors: [{ code: 7263, key_name: '$fbAnonId' }] }],
  [
    'a second error beside it',
    {
      attribute_errors: [
        { code: 8215, key_name: '$fbAnonId' },
        { code: 7263, key_name: '$firebaseAppInstanceId' },
      ],
    },
  ],
  ['no attribute errors', { message: 'bad request' }],
])('retries a 400 with %s', async (_, body) => {
  expect(await deliverRevenueAttributes('key', 'user', {}, answer(400, body))).toBe(false)
})

it('retries a 400 whose body is not JSON', async () => {
  const request = jest.fn().mockResolvedValue({
    status: 400,
    json: async () => {
      throw new SyntaxError('not json')
    },
  })
  expect(await deliverRevenueAttributes('key', 'user', {}, request)).toBe(false)
})
