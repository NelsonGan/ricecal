import assert from 'node:assert/strict'
import { test } from 'node:test'

import { clientNetwork } from './client-network.ts'

test('an IPv4 address is its own network', () => {
  assert.equal(clientNetwork('203.0.113.7'), '203.0.113.7')
  assert.equal(clientNetwork('::ffff:203.0.113.7'), '203.0.113.7')
})

test('every address in one IPv6 /64 is one network, however it is written', () => {
  for (const ip of [
    '2001:db8:0:1::1',
    '2001:db8:0:1:ffff:ffff:ffff:ffff',
    '2001:0DB8:0000:0001:0:0:0:2',
    '2001:db8::1:0:0:0:3',
  ]) {
    assert.equal(clientNetwork(ip), '2001:db8:0:1::/64', ip)
  }
  assert.equal(clientNetwork('2001:db8::'), '2001:db8:0:0::/64')
  assert.equal(clientNetwork('::1'), '0:0:0:0::/64')
})

test('the next /64 is another network', () => {
  assert.notEqual(clientNetwork('2001:db8:0:1::1'), clientNetwork('2001:db8:0:2::1'))
})

test('what is not an address is kept as it is', () => {
  for (const ip of ['', 'nonsense', 'a::b::c', '1:2:3', 'zzzz::1']) {
    assert.equal(clientNetwork(ip), ip)
  }
})
