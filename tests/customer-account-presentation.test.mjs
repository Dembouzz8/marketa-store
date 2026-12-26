import test from 'node:test'
import assert from 'node:assert/strict'

import { customerAuthReturn } from '../src/lib/customer-auth-return.ts'
import { customerFirstName, customerInitials } from '../src/lib/customer-name.ts'

test('customer name is derived only from a usable stored full name', () => {
  assert.equal(customerFirstName('  Aderemi   Daniel  '), 'Aderemi')
  assert.equal(customerFirstName('  '), null)
  assert.equal(customerFirstName(null), null)
  assert.equal(customerInitials('  Aderemi   Daniel  '), 'AD')
  assert.equal(customerInitials(null), 'M')
})

test('authentication return permits only approved customer destinations', () => {
  assert.equal(customerAuthReturn('/account/orders', false, false), '/account/orders')
  assert.equal(customerAuthReturn('/account/addresses', false, false), '/account/addresses')
  assert.equal(customerAuthReturn('//evil.example', false, false), '/')
  assert.equal(customerAuthReturn('/account/orders?next=//evil.example', false, false), '/')
  assert.equal(customerAuthReturn('https://evil.example', false, false), '/')
  assert.equal(customerAuthReturn('/account/orders', true, false), '/cart')
  assert.equal(customerAuthReturn('/account/orders', true, true), '/vendor/onboarding')
})
