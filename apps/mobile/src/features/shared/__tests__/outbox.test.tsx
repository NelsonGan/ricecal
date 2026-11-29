import { act, renderHook, waitFor } from '@testing-library/react-native'
import { useOutbox } from '../useOutbox'

const NONE = new Set<string>()

describe('useOutbox', () => {
  it('keeps a failed send, marked, to retry', async () => {
    const deliver = jest.fn().mockRejectedValue(new Error('offline'))
    const { result } = await renderHook(() => useOutbox('test:failed', deliver, NONE))
    await act(async () => result.current.send('hello'))
    await waitFor(() => expect(result.current.pending[0]?.state).toBe('failed'))
  })

  it('takes away a send that can never succeed rather than leaving it failed', async () => {
    const deliver = jest
      .fn()
      .mockRejectedValue(Object.assign(new Error('too large'), { discard: true }))
    const { result } = await renderHook(() => useOutbox('test:discard', deliver, NONE))
    await act(async () => result.current.send('📷'))
    await waitFor(() => expect(deliver).toHaveBeenCalled())
    await waitFor(() => expect(result.current.pending).toHaveLength(0))
  })
})
