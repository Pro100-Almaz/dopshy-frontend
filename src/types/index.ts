export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'arena_manager'
  | 'boxing_manager'
  | 'football_manager'
  | 'manager'
  | 'client'
  | 'coach'
  | 'accountant'
  | 'staff'

export interface User {
  id: string
  name: string
  email: string
  phone?: string
  role: UserRole
  avatar?: string
}

export interface DashboardSummary {
  todayBookings: number
  occupancyPercent: number
  unpaidBookings: number
  /** Ученики с абонементом — по всем направлениям академии. */
  activeStudents: number
}

export interface ScheduleSlot {
  id: number
  field: string
  time: string
  type: 'booking' | 'lesson'
  title: string
  status: 'confirmed' | 'in_progress' | 'completed' | 'cancelled'
}

export interface Payment {
  id: number
  client: string
  type: 'booking' | 'lesson' | 'membership'
  amount: number
  date: string
  status: 'paid' | 'pending' | 'overdue'
}

export interface Lesson {
  id: number
  title: string
  coach: string
  time: string
  students: number
  field: string
}

export interface Worker {
  id: number
  name: string
  role: string
  shift: string
  status: 'active' | 'break' | 'off'
}

// ── Публичное бронирование полей ──────────────────
export type FieldType = '5x5' | '6x6'

export type PricingType =
  | 'morning_day'
  | 'evening'
  | 'late_night'
  | 'after_midnight'
  | 'weekday_special'
export type PriceTable = Partial<Record<PricingType, number>>

export interface Field {
  id: string
  name: string
  type: FieldType
  indoor: boolean
  surface: string
  pricePerHour: number // базовая цена, ₸/час
  capacity: string
  sizeMeters: string
  photos: string[]
  amenities: string[]
  description: string
  pricing?: PriceTable
}

export type SlotStatus = 'available' | 'booked' | 'past'

// Режим повтора интервала (как в календаре): без повтора / ежедневно / еженедельно / ежемесячно.
export type RepeatMode = 'none' | 'daily' | 'weekly' | 'monthly'

/**
 * Правило повтора, привязанное к исходному интервалу выбора. Живёт в сторе и
 * переживает переключение недель — производные ячейки на будущих неделях
 * перерисовываются из него. `mode` здесь всегда ≠ 'none' (иначе правило удаляется).
 */
export interface RepeatRule {
  id: string // `${fieldId}|${date}|${start}|${end}` исходного интервала
  fieldId: string
  date: string // дата исходного интервала = дата старта повтора, 'yyyy-mm-dd'
  start: string // 'HH:mm'
  end: string // 'HH:mm'
  mode: Exclude<RepeatMode, 'none'>
  until: string // 'yyyy-mm-dd' — включительно
}

/** Слитный интервал из смежных 30-мин слотов (то, что уходит на бэкенд). */
export interface SlotInterval {
  id: string // совпадает с RepeatRule.id для того же интервала
  fieldId: string
  date: string
  start: string // 'HH:mm'
  end: string // 'HH:mm'
  price: number // сумма цен вошедших слотов
}

export interface SlotBooking {
  id: number
  phone: string
  start: string // 'HH:mm'
  end: string // 'HH:mm'
  total?: number
  state: string
  notes?: string
  isFsDopsy?: boolean
  needsClose?: boolean
}

export interface Slot {
  id: string
  fieldId: string
  date: string // ISO yyyy-mm-dd
  start: string // 'HH:mm'
  end: string // 'HH:mm'
  price: number
  status: SlotStatus
  booking?: SlotBooking // присутствует, когда status === 'booked'
}

export interface BookingDraft {
  fieldId: string
  slots: Slot[]
  name: string
  phone: string
}

export interface BookingConfirmation {
  ref: string
  field: Field
  slots: Slot[]
  total: number
  name: string
  phone: string
}

// Сырые статусы брони на бэкенде (значения enum) — используются при редактировании.
// awaiting_consent — бронь админа ждёт, пока клиент подтвердит её и примет оферту в WhatsApp.
export type BookingState =
  | 'draft'
  | 'awaiting_consent'
  | 'awaiting_payment'
  | 'confirmed'
  | 'cancelled'
  | 'unpaid'

/** Где клиент принял оферту; '' — согласия нет. */
export type ConsentChannel = 'bot' | 'site' | 'admin_bot' | ''
/** Как выставлен аванс: счёт Kaspi (ApiPay) или ссылка на оплату с подтверждением по чеку. */
export type BookingPaymentMethod = 'kaspi_invoice' | 'link' | 'hold_without_payment' | ''

export type BookingCloseStatus =
  | 'fs_dopsy'
  | 'contract'
  | 'closed'
  | 'not_applicable'
  | 'not_closed'
  | 'open'

export interface Booking {
  id: string
  ref: string // human-readable reference, e.g. 'BK-1042'
  customerName: string
  customerPhone: string
  customerId?: number
  fieldId: string
  fieldName: string
  fieldType?: FieldType // unknown for backend rows that only carry a numeric field id
  date: string // ISO yyyy-mm-dd
  start: string // 'HH:mm'
  end: string // 'HH:mm'
  total: number // ₸
  state: string // сырой статус с бэкенда (единственный источник статуса брони)
  createdAt: string // ISO datetime
  source?: string
  notes?: string // заметка менеджера к брони
  // Оплаты, ₸. С бэкенда приходят строками (см. BookingApi) — здесь уже числа.
  paidBot: number
  paidKaspiQr: number
  paidCash: number
  paidAvans: number // ожидаемый аванс; деньгами считается только при avansReceived
  avansReceived: boolean
  paidReceived: number // полученные деньги, считает сервер
  remaining: number | null // остаток, считает сервер; null — договор или неактивная бронь, < 0 — переплата
  closeStatus?: BookingCloseStatus
  needsClose: boolean // игра прошла, а бронь не закрыта
  hasContract: boolean // бронь создана в рамках контракта
  isFsDopsy: boolean // внутренняя бронь клуба: 0 ₸, без оплаты
  discountAmount?: number // скидка, применённая к брони (API пока может не отдавать)
  discountId?: string
  priceBeforeDiscount?: number
  kaspiPhone?: string // на какой номер выставлен счёт Kaspi; undefined — не выставлен
  consentAt?: string // ISO datetime принятия оферты; undefined — согласия нет
  consentChannel?: ConsentChannel
  paymentMethod?: BookingPaymentMethod
  firstPaidAt?: string // ISO datetime первой оплаты — от неё считаются 48 ч на возврат
  refundedTotal: number // сумма уже оформленных возвратов, ₸
}

export type BookingPeriod = 'today' | 'week' | 'month' | 'all_time'

// ── Manager: GET /api/manager/fields/ → { ok, data: FieldsInfoApi } ──
export interface FieldApi {
  id: number
  name: string
  format: string // joins to FieldPriceApi.format_name, e.g. '5x5'
  capacity: number | string | null
  description: string | null
}

export interface FieldPriceApi {
  format_name: string
  pricing_type: string
  price_per_hour: number | string
}

export interface FieldsInfoApi {
  prices: FieldPriceApi[]
  fields: FieldApi[]
}

export interface BookingApi {
  id: number
  field: number
  customer_name: string | null
  phone: string | null // у FS Dopsy пусто
  customer_id?: number | null
  time_start: string // 'HH:mm:ss'
  time_end: string // 'HH:mm:ss'
  price_total: string | null // decimal-строка, напр. "10000.00"
  state: string
  source: string
  notes: string | null
  date: string // ISO yyyy-mm-dd
  // Оплаты — decimal-строки ("0" / "10000.00"), могут быть null. Приводить через Number().
  paid_api: string | null
  paid_kaspi_qr: string | null
  paid_cash: string | null
  paid_avans: string | null // предоплата / аванс
  created_at: string // ISO datetime
  updated_at: string // ISO datetime
  has_contract: boolean
  is_fs_dopsy?: boolean
  avans_received?: boolean
  paid_received?: string | number | null
  remaining?: string | number | null
  close_status?: BookingCloseStatus | null
  needs_close?: boolean
  closed_at?: string | null // ISO datetime
  closed_by?: string | null // 'system:migration-077' — закрыта автоматически
  discount_id?: number | null
  discount_amount?: string | number | null
  price_before_discount?: string | number | null
  // Оферта и оплата. Бэкенд может не отдавать их у старых броней — все опциональны.
  kaspi_phone?: string | null // на какой номер выставлен счёт Kaspi; пусто — не выставлен
  consent_at?: string | null // ISO datetime или ""
  consent_channel?: ConsentChannel | null
  consent_text_version?: string | null
  offer_version?: string | null
  payment_method?: BookingPaymentMethod | null
  // Возвраты. Бэкенд может не отдавать их у старых версий — опциональны.
  first_paid_at?: string | null // ISO datetime первой оплаты или ""
  refunded_total?: string | number | null
}

// ── Возвраты: GET/POST /api/bookings/{id}/refunds ──
// Возврат уходит через ApiPay на Kaspi, с которого была оплата. Итог асинхронный:
// requested → processing → refunded | failed; checking — исход не подтверждён.
export type BookingRefundState =
  | 'requested'
  | 'processing'
  | 'checking'
  | 'refunded'
  | 'failed'
  | 'recorded'

export interface BookingRefundApi {
  id: number
  booking_id: number
  amount: number
  comment: string
  within_window: boolean | null
  created_by: string
  created_at: string
  method: 'apipay' | 'manual'
  state: BookingRefundState
  invoice_id: number | ''
  apipay_refund_id: number | ''
  error_code: string
  error_message: string // текст для администратора по коду ApiPay
}

/** Почему вернуть сейчас нельзя: нет оплат через ApiPay / идёт возврат / всё уже возвращено. */
export type RefundBlockedReason = 'no_apipay' | 'in_progress' | 'nothing_left' | null

export interface BookingRefundSummaryApi {
  price_total: number
  paid_total: number // все фактически полученные деньги (справочно)
  apipay_paid: number // из них — через Kaspi (ApiPay); только их можно вернуть
  refunded_total: number // уже возвращено
  pending_total: number // в обработке
  refundable: number // можно вернуть прямо сейчас, целые ₸
  blocked_reason: RefundBlockedReason
  invoice_id: number | null // счёт ApiPay, по которому уйдёт возврат
  refund_phone: string // номер Kaspi, оплативший этот счёт
  first_paid_at: string // ISO или "" — время оплаты неизвестно
  within_window: boolean | null // null — оплаты не было или время неизвестно
  window_hours: number
  refunds: BookingRefundApi[]
  refund?: BookingRefundApi
}

export interface BookedSlotApi {
  id: number
  field: number | null
  phone: string | null
  time_start: string | null // 'HH:mm:ss'
  time_end: string | null // 'HH:mm:ss'
  state: string
  source: string
  notes: string | null
  date: string | null // ISO yyyy-mm-dd
  reserved_until: string | null
  created_at: string | null
  updated_at: string | null
  is_fs_dopsy?: boolean
  needs_close?: boolean
}

// Полная карточка брони (GET /api/bookings/{id}) — данные бота, проброшенные
// как есть. Расширяет BookingApi дополнительными полями детали.
export interface BookingDetailApi extends BookingApi {
  reserved_until?: string | null // ISO datetime — до какого момента держится черновик
  group_transition?: string | null
  last_receipt_date?: string | null // 'yyyy-mm-dd'
  apipay_invoice_id?: string | number | null
  consent_step?: string | null
}

// ── Бот-ассистент: пауза для передачи диалога менеджеру ──────────────
// Почему пауза выставлена: вручную менеджером ('manual') или автоматически
// системой, когда менеджер ответил клиенту напрямую в WhatsApp ('auto').
export type PausedReason = 'manual' | 'auto' | null

// Полный статус (GET /bot-status/:phone, POST /batch).
export interface BotStatus {
  phone?: string
  paused: boolean
  paused_reason: PausedReason
}

// Ответ pause/resume — только флаг паузы, без причины.
export interface BotToggleResult {
  phone: string
  paused: boolean
}

export interface BotEnabledStatus {
  is_enabled: boolean
}

// WhatsApp-контакт — главная сущность списка (GET /bot-status/contacts).
// Это любой, кто писал боту; может иметь или не иметь брони.
export interface Contact {
  phone: string // канонический id: международные цифры без «+»
  name: string | null // имя из броней; null у контактов только-написавших
  texted: boolean // писал боту в WhatsApp
  has_booking: boolean // есть хотя бы одна бронь
  paused: boolean // true = бот выключен для контакта
  paused_reason: PausedReason
  last_activity: string | null // ISO datetime; список приходит отсортированным (новые сверху)
  is_registered: boolean
  is_regular_customer: boolean
}

export interface ContactPage {
  ok: boolean
  data: Contact[]
  page: number
  page_size: number
  total: number
  total_pages: number
}

// ── История действий (GET /manager/history) ─────────
// Запись журнала: изменение статуса брони, оплата и т.п. `source` имеет вид
// '<тип>:<значение>' — 'manager:username', 'chatbot:smth', 'landing:phone',
// 'account:email'. Нераспознанный формат отображается целиком.
export interface HistoryEntry {
  id: number
  booking_id: number | null
  customer_id: number | null
  discount_id: number | null
  source: string // '<kind>:<value>', напр. 'manager:almaz'
  description: string
  created_at: string // ISO datetime
}

// Канал действия — производное от source, для query-фильтра.
export type HistoryChannel = 'whatsapp' | 'manager'

// Распознанный тип источника (левая часть до ':'); 'other' — нет ':' или тип неизвестен.
export type SourceKind = 'manager' | 'chatbot' | 'landing' | 'account' | 'other'

// Разобранный источник: тип для иконки/цвета + текст для показа (правая часть,
// либо вся строка для 'other').
export interface ParsedSource {
  kind: SourceKind
  label: string
}

// Стандартный конверт постраничного ответа бэкенда.
export interface HistoryPage {
  ok: boolean
  data: HistoryEntry[]
  page: number
  page_size: number
  total: number
  total_pages: number
}
