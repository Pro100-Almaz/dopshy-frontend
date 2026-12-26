// Запуск: npm test (node:test, без фреймворков)
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  allowedTermActions,
  apiFieldErrors,
  defaultStartDate,
  formatDay,
  normalizeKzPhone,
  stateMeta,
  todayInAlmaty,
} from '../src/utils/subscription.ts'

test('сегодня считается по Алматы, а не по UTC', () => {
  assert.equal(todayInAlmaty(new Date('2027-01-09T20:30:00Z')), '2027-01-10')
  assert.equal(todayInAlmaty(new Date('2027-01-09T18:30:00Z')), '2027-01-09')
})

test('дата форматируется без сдвига часового пояса', () => {
  assert.equal(formatDay('2027-02-10'), '10.02.2027')
  assert.equal(formatDay(null), '—')
})

test('новый абонемент начинается не раньше окончания действующего', () => {
  const today = '2027-01-10'
  assert.equal(defaultStartDate(null, today), today)
  assert.equal(defaultStartDate({ display_state: 'expired', end_date: '2027-01-01' }, today), today)
  assert.equal(
    defaultStartDate({ display_state: 'expiring', end_date: '2027-01-12' }, today),
    '2027-01-12',
  )
  assert.equal(
    defaultStartDate({ display_state: 'cancelled', end_date: '2027-03-01' }, today),
    today,
  )
})

test('статусы: истёкший красный, истекающий жёлтый, без абонемента нейтральный', () => {
  assert.deepEqual(stateMeta('expired'), { label: 'Истёк', tone: 'danger' })
  assert.equal(stateMeta('expiring').tone, 'warning')
  assert.equal(stateMeta('pending_payment').label, 'Ожидает оплаты')
  assert.deepEqual(stateMeta(null), { label: 'Нет абонемента', tone: 'neutral' })
})

test('продление и заморозка: только с правом и только в подходящем статусе', () => {
  assert.deepEqual(allowedTermActions('active', false), [])
  assert.deepEqual(allowedTermActions('active', true), ['extend', 'freeze'])
  assert.deepEqual(allowedTermActions('expired', true), ['extend', 'freeze'])
  assert.deepEqual(allowedTermActions('frozen', true), ['extend', 'unfreeze'])
  assert.deepEqual(allowedTermActions('pending_payment', true), [])
  assert.deepEqual(allowedTermActions(null, true), [])
})

test('ошибка сервера попадает к своему полю', () => {
  const overlap = { code: 'SUBSCRIPTION_OVERLAP', message: 'Пересечение', details: {} }
  assert.deepEqual(apiFieldErrors(overlap), { start_date: 'Пересечение' })
  assert.deepEqual(
    apiFieldErrors({ code: 'VALIDATION', message: 'Плохо', details: { field: 'end_date' } }),
    { end_date: 'Плохо' },
  )
  assert.deepEqual(
    apiFieldErrors({
      message: 'Проверьте',
      details: { detail: [{ loc: ['body', 'days'], msg: 'x' }] },
    }),
    { days: 'Проверьте' },
  )
  assert.deepEqual(apiFieldErrors(new Error('сеть')), {})
})

test('телефон приводится к одному виду из любой записи', () => {
  for (const raw of ['+7 701 123 45 67', '87011234567', '77011234567', '7011234567']) {
    assert.equal(normalizeKzPhone(raw), '77011234567')
  }
  assert.equal(normalizeKzPhone('123'), null)
  assert.equal(normalizeKzPhone(null), null)
})
