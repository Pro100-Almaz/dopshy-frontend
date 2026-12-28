/**
 * Деньги и закрытие брони. Суммы «Получено» и «Остаток» считает сервер —
 * здесь только правила показа и предпросмотр до сохранения.
 */
import type { Booking } from '@/types'

export type BookingMoneyAction = 'close' | 'avans' | 'undoAvans' | 'reopen'

type MoneyRow = Pick<
  Booking,
  | 'date'
  | 'start'
  | 'state'
  | 'closeStatus'
  | 'avansReceived'
  | 'paidAvans'
  | 'paidBot'
  | 'paidCash'
  | 'paidKaspiQr'
  | 'remaining'
>

/** Бронь ещё не закрыта и живая: только такую можно закрыть или отметить в ней аванс. */
const isOpen = (b: Pick<MoneyRow, 'closeStatus'>) =>
  b.closeStatus === 'open' || b.closeStatus === 'not_closed'

/** Аванс указан, но деньги ещё не пришли: сумма ожидаемая, в «Получено» её нет. */
export function avansExpected(b: MoneyRow): boolean {
  return isOpen(b) && !b.avansReceived && b.paidBot <= 0 && b.paidAvans > 0
}

/** Какие действия с деньгами сейчас доступны. Порядок = порядок кнопок. */
export function bookingMoneyActions(
  b: MoneyRow,
  isAdmin: boolean,
  now: Date = new Date(),
): BookingMoneyAction[] {
  const actions: BookingMoneyAction[] = []
  const started = Date.parse(`${b.date}T${b.start}:00+05:00`) <= now.getTime()
  if (b.closeStatus === 'not_closed' || (b.closeStatus === 'open' && started)) actions.push('close')

  const waiting =
    b.state === 'awaiting_payment' || b.state === 'awaiting_consent' || b.state === 'unpaid'
  // `unpaid` сервер отдаёт как not_applicable, но поздний аванс возвращает такую бронь.
  const unpaid = b.state === 'unpaid' && b.closeStatus === 'not_applicable'
  if (!b.avansReceived && b.paidBot <= 0 && ((isOpen(b) && waiting) || unpaid || avansExpected(b)))
    actions.push('avans')

  if (isAdmin && b.closeStatus === 'closed') actions.push('reopen')
  if (isAdmin && isOpen(b) && b.avansReceived && b.paidBot <= 0) actions.push('undoAvans')
  return actions
}

/** Остаток, который получится после закрытия: остаток сервера минус внесённая разница. */
export function remainingAfterClose(
  b: MoneyRow,
  entered: { cash: number; qr: number; avans: boolean },
): number {
  return (
    (b.remaining ?? 0) -
    (entered.cash - b.paidCash) -
    (entered.qr - b.paidKaspiQr) -
    (entered.avans ? b.paidAvans : 0)
  )
}
