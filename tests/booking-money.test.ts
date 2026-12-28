import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  avansExpected,
  bookingMoneyActions,
  remainingAfterClose,
} from '../src/utils/bookingMoney.ts'

const now = new Date('2026-12-28T10:30:00+05:00')
const row = (o = {}) => ({
  date: '2026-12-28',
  start: '10:00',
  state: 'confirmed',
  closeStatus: 'open' as const,
  avansReceived: false,
  paidAvans: 0,
  paidBot: 0,
  paidCash: 0,
  paidKaspiQr: 0,
  remaining: 20000,
  ...o,
})
const acts = (o = {}, admin = false) => bookingMoneyActions(row(o), admin, now)

test('закрыть можно только начавшуюся игру', () => {
  assert.deepEqual(acts(), ['close'])
  assert.deepEqual(acts({ start: '11:00' }), [])
  assert.deepEqual(acts({ closeStatus: 'not_closed' }), ['close'])
})

test('аванс отмечают на ожидающих и неоплаченных, но не после оплаты через Kaspi', () => {
  assert.deepEqual(acts({ start: '11:00', state: 'awaiting_payment' }), ['avans'])
  assert.deepEqual(acts({ state: 'unpaid', closeStatus: 'not_applicable' }), ['avans'])
  assert.deepEqual(acts({ start: '11:00', paidAvans: 5000 }), ['avans'])
  assert.deepEqual(acts({ start: '11:00', state: 'awaiting_payment', paidBot: 5000 }), [])
  assert.deepEqual(acts({ state: 'cancelled', closeStatus: 'not_applicable', paidAvans: 5000 }), [])
  assert.equal(avansExpected(row({ paidAvans: 5000, avansReceived: true })), false)
})

test('открыть заново и снять аванс может только админ', () => {
  assert.deepEqual(acts({ closeStatus: 'closed' }), [])
  assert.deepEqual(acts({ closeStatus: 'closed' }, true), ['reopen'])
  assert.deepEqual(acts({ start: '11:00', avansReceived: true, paidAvans: 5000 }), [])
  assert.deepEqual(acts({ start: '11:00', avansReceived: true, paidAvans: 5000 }, true), [
    'undoAvans',
  ])
})

test('договор, FS Dopsy и старый сервер без close_status — без действий', () => {
  for (const closeStatus of ['contract', 'fs_dopsy', undefined])
    assert.deepEqual(acts({ closeStatus, state: 'awaiting_payment', paidAvans: 1 }, true), [])
})

test('остаток после закрытия считается от остатка сервера', () => {
  const b = row({ paidCash: 3000, paidAvans: 5000, remaining: 17000 })
  assert.equal(remainingAfterClose(b, { cash: 3000, qr: 0, avans: false }), 17000)
  assert.equal(remainingAfterClose(b, { cash: 10000, qr: 5000, avans: true }), 0)
  assert.equal(remainingAfterClose(b, { cash: 30000, qr: 0, avans: false }), -10000)
})
