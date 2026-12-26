/**
 * Правила отображения абонемента: статусы, даты, ошибки у полей.
 *
 * Деньги и даты считает сервер (`quote`); здесь только то, что нужно для показа.
 * Файл не импортирует ничего в рантайме, поэтому тесты гоняются голым node.
 */
import type { PillTone } from '@/components/academy/StatusPill.vue'

export type SubscriptionDisplayState =
  | 'pending_payment'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'frozen'
  | 'cancelled'

export type TermAction = 'extend' | 'freeze'

const STATE_META: Record<SubscriptionDisplayState, { label: string; tone: PillTone }> = {
  pending_payment: { label: 'Ожидает оплаты', tone: 'info' },
  active: { label: 'Активен', tone: 'pitch' },
  expiring: { label: 'Истекает', tone: 'warning' },
  expired: { label: 'Истёк', tone: 'danger' },
  frozen: { label: 'Заморожен', tone: 'neutral' },
  cancelled: { label: 'Отменён', tone: 'neutral' },
}

export function stateMeta(state?: SubscriptionDisplayState | null): {
  label: string
  tone: PillTone
} {
  return (state && STATE_META[state]) || { label: 'Нет абонемента', tone: 'neutral' }
}

const almatyDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Almaty',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Сегодня по Алматы в виде 'YYYY-MM-DD' — в этой же зоне считает сервер. */
export function todayInAlmaty(now: Date = new Date()): string {
  return almatyDay.format(now)
}

/** '2027-02-10' → '10.02.2027'. Без Date: иначе дата съезжает в западных поясах. */
export function formatDay(value?: string | null): string {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : '—'
}

/** Начало нового абонемента: сегодня либо день окончания ещё действующего. */
export function defaultStartDate(
  current: { display_state: SubscriptionDisplayState; end_date: string } | null | undefined,
  today: string = todayInAlmaty(),
): string {
  if (!current || current.display_state === 'cancelled') return today
  return current.end_date > today ? current.end_date : today
}

/** Срок меняют у оплаченного абонемента, в том числе истёкшего и замороженного сейчас. */
export function allowedTermActions(state?: SubscriptionDisplayState | null): TermAction[] {
  return state && state !== 'pending_payment' && state !== 'cancelled' ? ['extend', 'freeze'] : []
}

/** На сколько дней сдвинется окончание: оба дня диапазона входят в заморозку. */
export function freezeShift(
  from: string,
  to: string,
  endDate: string,
): { days: number; endDate: string } | null {
  const DAY = 86_400_000
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1
  if (!(days >= 1)) return null
  const end = new Date(Date.parse(endDate.slice(0, 10)) + days * DAY)
  return { days, endDate: end.toISOString().slice(0, 10) }
}

const FIELD_BY_CODE: Record<string, string> = {
  SUBSCRIPTION_OVERLAP: 'start_date',
  PHONE_TAKEN: 'new_phone',
}

/** Поле → текст ошибки. Пусто — ошибка общая, её показываем строкой под формой. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  if (!error || typeof error !== 'object') return {}
  const {
    code,
    details,
    message = '',
  } = error as {
    code?: string
    message?: string
    details?: { field?: unknown; detail?: unknown }
  }

  if (typeof details?.field === 'string') return { [details.field]: message }
  if (Array.isArray(details?.detail)) {
    const fields = details.detail
      .map((item: { loc?: unknown[] }) => item?.loc?.[item.loc.length - 1])
      .filter((field): field is string => typeof field === 'string')
    return Object.fromEntries(fields.map((field) => [field, message]))
  }
  return code && FIELD_BY_CODE[code] ? { [FIELD_BY_CODE[code]]: message } : {}
}

/** Телефон РК из любой записи → '77011234567'; непохожее на номер — null. */
export function normalizeKzPhone(raw?: string | null): string | null {
  const digits = (raw ?? '').replace(/\D/g, '')
  if (digits.length === 10 && digits.startsWith('7')) return `7${digits}`
  return /^[78]\d{10}$/.test(digits) ? `7${digits.slice(1)}` : null
}
