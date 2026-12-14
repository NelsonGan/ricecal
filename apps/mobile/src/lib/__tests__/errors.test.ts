import { neverArrived } from '../errors'

/**
 * Which caught failures are the phone's network rather than news. The shapes
 * are what supabase-js returns: what the fetch threw, caught, as an error with
 * no code and a message of "<name>: <message>".
 */

it('counts a request lost on the way, on a phone and in Node', () => {
  // On iOS 1.4.0, filed as `announcement_seen` on 2026-12-04.
  expect(
    neverArrived({
      message: 'Error: fetch failed: The network connection was lost.',
      details: '',
      hint: '',
      code: '',
    }),
  ).toBe(true)
  // Expo's fetch on a simulator with the local API stopped.
  expect(
    neverArrived({
      message: 'Error: fetch failed: UnexpectedException: Could not connect to the server.',
      code: '',
    }),
  ).toBe(true)
  // What Node's fetch says for a port nobody listens on.
  expect(neverArrived({ message: 'TypeError: fetch failed', code: '' })).toBe(true)
})

it('does not count an answer from the server, or anything else', () => {
  expect(neverArrived({ message: 'permission denied for function x', code: '42501' })).toBe(false)
  // A server message that mentions a failed fetch is still an answer.
  expect(neverArrived({ message: 'upstream fetch failed', code: 'P0001' })).toBe(false)
  // A body that is not JSON comes back with no code and the body as its message.
  expect(neverArrived({ message: '<html>502 Bad Gateway: fetch failed upstream</html>' })).toBe(
    false,
  )
  expect(neverArrived(new Error('Expected a row, got none'))).toBe(false)
  expect(neverArrived(null)).toBe(false)
  expect(neverArrived(undefined)).toBe(false)
  expect(neverArrived('fetch failed')).toBe(false)
})
