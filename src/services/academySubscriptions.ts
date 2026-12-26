/**
 * Абонементы академии: оформление, оплата, продление, справочники,
 * комментарии, архив и правка клиентов.
 *
 * Все запросы идут только с JWT, без `X-API-Key`: бэкенд берёт из токена автора
 * действия и его права, а с ключом записал бы в историю «сервис».
 */
import {
  entityFrom,
  listFrom,
  type SportKey,
  type TrainerRef,
  type CurrentSubscription,
} from './academy'
import { ApiError, apiFetch, apiFetchBlob } from './api'

// ── Модели ──────────────────────────────────────────────────────────

export type PaymentMethod = 'kaspi_terminal' | 'kaspi_remote' | 'cash'

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  kaspi_terminal: 'Kaspi терминал',
  kaspi_remote: 'Kaspi удалённо',
  cash: 'Наличные',
}

export interface SubscriptionType {
  id: number
  name: string
  audience: 'child' | 'adult'
  duration_months: number
  price: number
  perks: string | null
  is_active: boolean
  sort_order: number
}

export interface DiscountType {
  id: number
  name: string
  amount: number
  is_active: boolean
}

export interface Trainer extends TrainerRef {
  is_active: boolean
}

export interface SubscriptionQuote {
  base_price: number
  discount_amount: number
  final_price: number
  start_date: string
  end_date: string
  /** Продление: срок идёт с окончания старого абонемента, а не с даты оплаты. */
  is_renewal: boolean
}

export type SubscriptionEventKind =
  | 'created'
  | 'payment_confirmed'
  | 'extended'
  | 'frozen'
  | 'dates_edited'
  | 'cancelled'

export interface SubscriptionEvent {
  id: number
  kind: SubscriptionEventKind
  days: number | null
  reason: string | null
  old_end_date: string | null
  new_end_date: string | null
  /** Диапазон заморозки, только у `frozen`. */
  from_date?: string | null
  to_date?: string | null
  /** Только у `payment_confirmed`. */
  amount?: number | null
  payment_method?: PaymentMethod | null
  actor_name: string | null
  actor_email: string | null
  created_at: string
}

export interface Subscription extends CurrentSubscription {
  user_id: number
  student_name?: string | null
  parent_phone?: string | null
  group_name?: string | null
  type_name: string
  base_price: number
  discount_amount: number
  discount_name: string | null
  custom_discount_reason: string | null
  payment_method: PaymentMethod
  created_by_name: string | null
  created_at: string
  events?: SubscriptionEvent[]
}

interface PriceRequest {
  student_id: number
  type_id: number
  discount_type_id?: number
  /** Своя скидка: сервер принимает только от админа и только с причиной. */
  custom_discount_amount?: number
  /** Срок считает сервер; дату задаёт только админ — тем, кто уже оплатил вне системы. */
  start_date?: string
}

export interface CreateSubscriptionPayload extends PriceRequest {
  group_id: number
  custom_discount_reason?: string
  start_date_reason?: string
  payment_method: PaymentMethod
  comment?: string
}

export interface StudentComment {
  id: number
  text: string
  author_name: string | null
  created_at: string
  attachment: { name: string; mime: string } | null
}

// ── Запросы ─────────────────────────────────────────────────────────

function send(method: 'POST' | 'PATCH' | 'DELETE', path: string, body: object = {}) {
  return apiFetch<unknown>(path, { method, body: JSON.stringify(body) })
}

const inactiveQuery = (include: boolean) => (include ? '?include_inactive=true' : '')

/** Справочники устроены одинаково: список и сохранение (без id — создание). */
function catalog<T extends { id: number }>(path: string, key: string) {
  return {
    async list(sport: SportKey, includeInactive = false): Promise<T[]> {
      const data = await apiFetch<unknown>(`/${sport}/${path}${inactiveQuery(includeInactive)}`)
      return listFrom<T>(data, [key])
    },
    async save(sport: SportKey, values: Partial<Omit<T, 'id'>>, id?: number): Promise<void> {
      if (id === undefined) await send('POST', `/${sport}/${path}`, values)
      else await send('PATCH', `/${sport}/${path}/${id}`, values)
    },
  }
}

export const subscriptionTypes = catalog<SubscriptionType>(
  'subscription-types',
  'subscription_types',
)
export const discountTypes = catalog<DiscountType>('discount-types', 'discount_types')
export const trainers = catalog<Trainer>('trainers', 'trainers')

export async function quoteSubscription(
  sport: SportKey,
  payload: PriceRequest,
): Promise<SubscriptionQuote> {
  return entityFrom(await send('POST', `/${sport}/subscriptions/quote`, payload), ['quote'])
}

export async function createSubscription(
  sport: SportKey,
  payload: CreateSubscriptionPayload,
): Promise<Subscription> {
  return entityFrom(await send('POST', `/${sport}/subscriptions`, payload), ['subscription'])
}

export async function listPendingSubscriptions(sport: SportKey): Promise<Subscription[]> {
  const data = await apiFetch<unknown>(`/${sport}/subscriptions?status=pending_payment`)
  return listFrom<Subscription>(data, ['subscriptions'])
}

export async function listStudentSubscriptions(
  sport: SportKey,
  studentId: number,
): Promise<Subscription[]> {
  const data = await apiFetch<unknown>(`/${sport}/students/${studentId}/subscriptions`)
  return listFrom<Subscription>(data, ['subscriptions'])
}

export type SubscriptionAction = 'cancel' | 'extend' | 'freeze'

/** Деньги получены: абонемент становится активным, в ответе — уже точные даты. */
export async function confirmPayment(
  sport: SportKey,
  subscriptionId: number,
  method: PaymentMethod,
): Promise<Subscription> {
  const data = await subscriptionAction(sport, subscriptionId, 'confirm-payment', {
    payment_method: method,
  })
  return entityFrom(data, ['subscription'])
}

export async function runSubscriptionAction(
  sport: SportKey,
  subscriptionId: number,
  action: SubscriptionAction,
  body: { reason?: string; days?: number; from_date?: string; to_date?: string } = {},
): Promise<void> {
  await subscriptionAction(sport, subscriptionId, action, body)
}

async function subscriptionAction(
  sport: SportKey,
  subscriptionId: number,
  action: SubscriptionAction | 'confirm-payment',
  body: object,
): Promise<unknown> {
  try {
    return await send('POST', `/${sport}/subscriptions/${subscriptionId}/${action}`, body)
  } catch (e) {
    // Переводим здесь, а не в api.ts: тот же код с другим смыслом приходит от договоров.
    if (!(e instanceof ApiError) || e.code !== 'INVALID_STATE') throw e
    const text =
      e.details?.field === 'from_date'
        ? 'Эти дни пересекаются с прошлой заморозкой.'
        : 'Действие недоступно для текущего статуса абонемента.'
    throw new ApiError(e.status, text, e.code, e.details)
  }
}

// ── Касса ───────────────────────────────────────────────────────────

export interface PaymentsLog {
  payments: {
    subscription_id: number
    confirmed_at: string
    student_name: string | null
    type_name: string | null
    amount: number
    payment_method: PaymentMethod
    confirmed_by_name: string | null
    confirmed_by_email: string | null
    /** Что с абонементом сейчас. Из кассы строка не уходит: деньги в тот день приняли. */
    status?: CurrentSubscription['status'] | 'deleted'
  }[]
  totals: Record<PaymentMethod | 'total', number>
}

export async function getPaymentsLog(sport: SportKey, date: string): Promise<PaymentsLog> {
  return entityFrom(await apiFetch<unknown>(`/${sport}/payments-log?date=${date}`), [])
}

/** Найти или создать ученика из пробного; `subscribed` при этом не меняется. */
export async function studentFromTrial(sport: SportKey, trialId: number): Promise<number> {
  const data = await send('POST', `/${sport}/trials/${trialId}/student`)
  return Number(entityFrom<{ student_id: number }>(data, []).student_id)
}

// ── Комментарии ─────────────────────────────────────────────────────

export const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024

export async function listComments(sport: SportKey, studentId: number): Promise<StudentComment[]> {
  const data = await apiFetch<unknown>(`/${sport}/students/${studentId}/comments`)
  return listFrom<StudentComment>(data, ['comments'])
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // data:<mime>;base64,<данные> — серверу нужна только вторая часть.
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('Не удалось прочитать файл.'))
    reader.readAsDataURL(file)
  })
}

export async function addComment(
  sport: SportKey,
  studentId: number,
  text: string,
  file?: File | null,
): Promise<void> {
  const attachment = file
    ? { name: file.name, mime: file.type, base64: await toBase64(file) }
    : undefined
  await send('POST', `/${sport}/students/${studentId}/comments`, { text, attachment })
}

export async function fetchAttachment(sport: SportKey, commentId: number): Promise<Blob> {
  return (await apiFetchBlob(`/${sport}/comments/${commentId}/attachment`)).blob
}

// ── Архив, удаление, клиенты ────────────────────────────────────────

export async function setStudentArchived(
  sport: SportKey,
  studentId: number,
  archived: boolean,
): Promise<void> {
  await send('POST', `/${sport}/students/${studentId}/${archived ? 'archive' : 'restore'}`)
}

export async function deleteStudent(sport: SportKey, studentId: number): Promise<void> {
  await send('DELETE', `/${sport}/students/${studentId}`)
}

/** ФИО и телефон родителя — сразу у всех его детей; телефон меняется во всех направлениях. */
export async function updateClient(
  sport: SportKey,
  phone: string,
  values: { parent_name?: string | null; new_phone?: string },
): Promise<void> {
  await send('PATCH', `/${sport}/clients/${encodeURIComponent(phone)}`, values)
}
