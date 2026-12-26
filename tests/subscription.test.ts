// Запуск: npm test (node:test, без фреймворков)
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  allowedTermActions,
  apiFieldErrors,
  defaultStartDate,
  formatDay,
  freezeShift,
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

test('продление и заморозка: у любого оплаченного, но не ждущего оплаты и не отменённого', () => {
  for (const state of ['active', 'expiring', 'expired', 'frozen'] as const) {
    assert.deepEqual(allowedTermActions(state), ['extend', 'freeze'])
  }
  for (const state of ['pending_payment', 'cancelled', null] as const) {
    assert.deepEqual(allowedTermActions(state), [])
  }
})

test('заморозка сдвигает окончание на все дни диапазона включительно', () => {
  assert.deepEqual(freezeShift('2027-01-10', '2027-01-10', '2027-02-12'), {
    days: 1,
    endDate: '2027-02-13',
  })
  assert.deepEqual(freezeShift('2027-02-20', '2027-03-05', '2027-02-25'), {
    days: 14,
    endDate: '2027-03-11',
  })
  assert.equal(freezeShift('2027-01-11', '2027-01-10', '2027-02-12'), null)
  assert.equal(freezeShift('', '2027-01-10', '2027-02-12'), null)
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
