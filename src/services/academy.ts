/**
 * Единый слой данных академии для всех видов спорта.
 *
 * ТЗ §6.2: «Бір кодбаза — SPORT_TYPE айнымалысы арқылы конфигурацияланады» —
 * одна кодовая база, вид спорта задаётся параметром. Раньше футбол и бокс были
 * двумя почти идентичными сервисами (по ~200 строк) и шестью почти
 * идентичными страницами; любая правка в одном виде спорта не доезжала до
 * второго. Здесь один сервис и один набор страниц на оба направления.
 *
 * Treat student and academy_user as the same domain entity. student is only the
 * sport-scoped API name. Do not create separate models or frontend stores for
 * them. Use one shared AcademyUser type and apply sport filtering/validation at
 * the API boundary.
 */
import type { SubscriptionDisplayState } from '@/utils/subscription'
import { apiFetch, ruError } from './api'

// ── Виды спорта ─────────────────────────────────────────────────────

export type SportKey = 'football' | 'boxing'

export interface SportConfig {
  /** Ключ вида спорта — он же сегмент URL и префикс API. */
  key: SportKey
  /** Название направления: «Футбольная академия». */
  title: string
  /** Короткая подпись для переключателя и заголовков: «Футбол». */
  label: string
  /** Родительный падеж для фраз вида «группы футбола». */
  genitive: string
  /** `group_type` в ответе бэкенда — на случай клиентской фильтрации. */
  groupType: string
}

export const SPORTS: Record<SportKey, SportConfig> = {
  football: {
    key: 'football',
    title: 'Футбольная академия',
    label: 'Футбол',
    genitive: 'футбола',
    groupType: 'football',
  },
  boxing: {
    key: 'boxing',
    title: 'Академия бокса',
    label: 'Бокс',
    genitive: 'бокса',
    groupType: 'boxing',
  },
}

export const SPORT_KEYS = Object.keys(SPORTS) as SportKey[]

export function isSportKey(value: unknown): value is SportKey {
  return typeof value === 'string' && value in SPORTS
}

/** Вид спорта из параметра маршрута; футбол — значение по умолчанию. */
export function resolveSport(value: unknown): SportKey {
  return isSportKey(value) ? value : 'football'
}

// ── Модели ──────────────────────────────────────────────────────────

/**
 * Одна строка расписания: бэкенд отдаёт по строке на каждый тренировочный
 * день, поэтому группа с двумя днями приходит двумя строками с одинаковым
 * `group_id`. Поля из ТЗ §4.1 (`age_min`, `age_max`, `shift`, `is_active`)
 * бэкенд отдаёт не всегда — интерфейс показывает их только когда они пришли.
 */
export interface AcademyGroup {
  id: string
  group_id: number
  group_type: string
  group_name: string
  max_cap: number | null
  curr_cap: number | null
  training_day: string
  training_day_value: number | null
  training_day_label: string
  start_time: string
  end_time: string
  // Необязательные поля из ТЗ §4.1 — приходят, если бэкенд их отдаёт.
  age_min?: number | null
  age_max?: number | null
  shift?: string | null
  is_active?: boolean | null
  audience?: 'child' | 'adult' | null
  trainer?: TrainerRef | null
  assistant_trainer?: TrainerRef | null
  /** Имя тренера строкой: у старых групп оно есть и без записи в справочнике. */
  trainer_name?: string | null
}

export interface TrainerRef {
  id: number
  full_name: string
}

/** Абонемент в строке ученика — то, что нужно списку. */
export interface CurrentSubscription {
  id: number
  status: 'pending_payment' | 'active' | 'cancelled'
  display_state: SubscriptionDisplayState
  start_date: string
  end_date: string
  final_price: number
  payment_method?: 'kaspi_terminal' | 'kaspi_remote' | 'cash' | null
}

export type PendingRenewal = Pick<
  CurrentSubscription,
  'id' | 'final_price' | 'payment_method' | 'start_date' | 'end_date'
>

export type AcademyUserExperience = 'Beginner' | 'Intermediate' | 'Advanced'
export type AcademyUserSchoolShift = 'morning' | 'afternoon'

export interface AcademyUser {
  id: number
  student_id?: number

  name: string
  child_name?: string

  birth_year?: number | null
  child_birth_year?: number | null

  parent_phone?: string | null
  total_trials?: number
  subscribed?: boolean
  experience?: AcademyUserExperience | null
  school_shift?: AcademyUserSchoolShift | null

  assigned_group_id?: number | null

  // Display-only compatibility fields. The backend may include these in list
  // responses; forms still edit only the canonical AcademyUserFormValues fields.
  age?: number | null
  birthdate?: string
  assigned_group?: string
  assigned_group_name?: string | null

  current_subscription?: CurrentSubscription | null
  /** Неоплаченное продление, пока действующий абонемент ещё идёт. */
  pending_renewal?: PendingRenewal | null
  parent_name?: string | null
  child_birth_date?: string | null
  archived_at?: string | null
}

export type Student = AcademyUser
export type FootballStudent = AcademyUser
export type BoxingStudent = AcademyUser
export type AcademyStudent = AcademyUser

export type AcademyUserFormValues = {
  name: string
  birth_year?: number | null
  parent_phone?: string | null
  total_trials?: number
  subscribed?: boolean
  experience?: AcademyUserExperience | null
  school_shift?: AcademyUserSchoolShift | null
  parent_name?: string | null
  child_birth_date?: string | null
}

export type AcademyUserProfilePatch = Partial<AcademyUserFormValues>

export type CreateSportAcademyUserPayload = AcademyUserFormValues & {
  assigned_group_id: number
}

export type AssignAcademyUserPayload = {
  group_id: number
}

export interface AcademyTrial {
  id: string
  trial_id: number
  group_id: string
  assigned_group_id: string | number | null
  assigned_group_name: string | null
  child_name: string
  child_age: number | null
  birthdate: string
  language: string
  phone: string
  trial_day: string
  start_time: string
  end_time: string
  state: string
  state_label: string
  notes: string
  attended: boolean
  /** Отметка менеджера: в отличие от `attended`, отличает «не пришёл» от «не отмечено». */
  attendance_state: AttendanceState
  subscribed: boolean
  user: AcademyStudent | null
  // Необязательные поля из ТЗ §4.2 — приходят, если бэкенд их отдаёт.
  created_at?: string | null
  timestamp?: string | null
  shift?: string | null
  school_time?: string | null
}

export type AttendanceState = 'pending' | 'attended' | 'missed'

/** PATCH /manager/academy_groups/{id}: базовые поля и будущий массив дней. */
export interface UpdateGroupPayload {
  group_name?: string
  max_cap?: number
  start_time?: string
  end_time?: string
  training_days?: GroupTrainingDayPayload[]
  age_min?: number | null
  age_max?: number | null
  shift?: string | null
  is_active?: boolean
  trainer_id?: number
  assistant_trainer_id?: number | null
}

export interface GroupTrainingDayPayload {
  training_day: string
  training_day_value: number
  start_time: string
  end_time: string
}

export interface CreateGroupPayload extends Omit<UpdateGroupPayload, 'training_days'> {
  group_name: string
  group_type: string
  max_cap: number
  training_days?: GroupTrainingDayPayload[]
}

// ── Разбор ответов ──────────────────────────────────────────────────

const MANAGER_API_KEY = import.meta.env.VITE_MANAGER_API_KEY || ''

const academyHeaders: Record<string, string> = MANAGER_API_KEY
  ? { 'X-API-Key': MANAGER_API_KEY }
  : {}

/**
 * Академические ручки живут за менеджерским API-ключом и на 401 не должны
 * выкидывать менеджера из сессии — иначе истёкший ключ выглядит как
 * разлогин.
 */
const academyRequest = {
  skipSessionExpiredRedirect: true,
  headers: academyHeaders,
} as const

function subscribedQuery(subscribed?: boolean): string {
  return subscribed === undefined ? '' : `?subscribed=${subscribed ? 'true' : 'false'}`
}

/**
 * Снимает один или несколько конвертов `{ ok, data }`.
 *
 * Новый gateway может вернуть backend-конверт, внутри которого лежит
 * bot-конверт: `{ ok: true, data: { ok: true, data: { groups: [...] } } }`.
 */
export function unwrapAcademyPayload(data: unknown): unknown {
  let payload = data

  while (payload && typeof payload === 'object' && ('ok' in payload || 'data' in payload)) {
    const envelope = payload as {
      ok?: unknown
      data?: unknown
      detail?: unknown
      message?: unknown
    }
    if (envelope.ok === false) {
      const detail = typeof envelope.detail === 'string' ? envelope.detail : undefined
      const message = typeof envelope.message === 'string' ? envelope.message : undefined
      throw new Error(detail || message ? ruError(400, detail || message) : 'Запрос к API академии не удался')
    }
    if (!('data' in envelope)) break
    payload = envelope.data
  }

  return payload
}

export function listFrom<T>(data: unknown, keys: string[]): T[] {
  const payload = unwrapAcademyPayload(data)
  if (Array.isArray(payload)) return payload as T[]
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key] as T[]
    }
  }
  return []
}

export function entityFrom<T>(data: unknown, keys: string[]): T {
  const payload = unwrapAcademyPayload(data)
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of keys) {
      if (record[key] && typeof record[key] === 'object') return record[key] as T
    }
  }
  return payload as T
}

function academyUserId(record: Record<string, unknown>): number {
  const raw = record.id ?? record.student_id
  const id = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(id) ? id : 0
}

function nullableNumber(value: unknown): number | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function nullableString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  return String(value)
}

function normalizeAcademyUser(value: AcademyUser): AcademyUser
function normalizeAcademyUser(value: unknown): AcademyUser
function normalizeAcademyUser(value: unknown): AcademyUser {
  if (!value || typeof value !== 'object') return value as AcademyUser

  const record = value as Record<string, unknown>
  const name = String(record.name ?? record.child_name ?? '')
  const birthYear = nullableNumber(record.birth_year ?? record.child_birth_year)
  const assignedGroupId = nullableNumber(record.assigned_group_id)

  return {
    ...(record as unknown as AcademyUser),
    id: academyUserId(record),
    student_id: nullableNumber(record.student_id) ?? undefined,
    name,
    child_name: optionalString(record.child_name),
    birth_year: birthYear,
    child_birth_year: nullableNumber(record.child_birth_year),
    parent_phone: nullableString(record.parent_phone) ?? null,
    total_trials: nullableNumber(record.total_trials) ?? 0,
    subscribed: typeof record.subscribed === 'boolean' ? record.subscribed : undefined,
    assigned_group_id: assignedGroupId ?? null,
    birthdate: optionalString(record.birthdate) || optionalString(record.child_birth_date) || '',
    assigned_group: optionalString(record.assigned_group) ?? '',
    assigned_group_name: nullableString(record.assigned_group_name) ?? null,
  }
}

function profilePayload(values: AcademyUserProfilePatch): AcademyUserProfilePatch {
  return {
    ...(values.name !== undefined ? { name: values.name } : {}),
    ...(values.birth_year !== undefined ? { birth_year: values.birth_year } : {}),
    ...(values.parent_phone !== undefined ? { parent_phone: values.parent_phone } : {}),
    ...(values.total_trials !== undefined ? { total_trials: values.total_trials } : {}),
    ...(values.subscribed !== undefined ? { subscribed: values.subscribed } : {}),
    ...(values.experience !== undefined ? { experience: values.experience } : {}),
    ...(values.school_shift !== undefined ? { school_shift: values.school_shift } : {}),
    ...(values.parent_name !== undefined ? { parent_name: values.parent_name } : {}),
    ...(values.child_birth_date !== undefined
      ? { child_birth_date: values.child_birth_date }
      : {}),
  }
}

function managerAcademyUsersPath(groupType?: SportKey): string {
  return `/manager/academy_users${groupType ? `?group_type=${groupType}` : ''}`
}

// ── Чтение ──────────────────────────────────────────────────────────

export async function listGroups(sport: SportKey): Promise<AcademyGroup[]> {
  const data = await apiFetch<unknown>(`/${sport}/groups`, academyRequest)
  return listFrom<AcademyGroup>(data, ['groups', 'results', 'items']).map((group) => {
    // До выкладки нового бэкенда `trainer` — строка с именем, после — объект.
    const trainer = group.trainer as unknown
    return typeof trainer === 'string'
      ? { ...group, trainer: null, trainer_name: trainer || null }
      : group
  })
}

/**
 * Бэкенд отдаёт пробные то нормализованными, то сырыми из бота: `group_id`
 * числом, без `id` и `assigned_group_name`, с `null` в строковых полях.
 * Приводим к одному виду, иначе страница падает на строковых методах.
 */
function normalizeTrial(value: unknown, groupNames: Map<string, string>): AcademyTrial {
  const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const trialId = nullableNumber(record.trial_id ?? record.id) ?? 0
  const groupId = record.group_id == null ? '' : String(record.group_id)
  const text = (field: unknown) => (field == null ? '' : String(field))
  const birthYear = nullableNumber(record.child_birth_year)
  const attended = record.attended === true
  const state = record.attendance_state

  return {
    ...(record as unknown as AcademyTrial),
    id: text(record.id) || String(trialId),
    trial_id: trialId,
    group_id: groupId,
    assigned_group_id: groupId || null,
    assigned_group_name:
      nullableString(record.assigned_group_name) ?? (groupNames.get(groupId) || null),
    child_name: text(record.child_name),
    // Бот отдаёт только год рождения — возраст считаем по нему.
    child_age:
      nullableNumber(record.child_age) ??
      (birthYear ? new Date().getFullYear() - birthYear : null),
    birthdate: text(record.birthdate),
    language: text(record.language),
    phone: text(record.phone ?? record.parent_phone),
    trial_day: text(record.trial_day ?? record.trial_date),
    start_time: text(record.start_time),
    end_time: text(record.end_time),
    state: text(record.state),
    state_label: text(record.state_label),
    notes: text(record.notes),
    attended,
    attendance_state:
      state === 'pending' || state === 'attended' || state === 'missed'
        ? state
        : attended
          ? 'attended'
          : 'pending',
    subscribed: record.subscribed === true,
    user: record.user && typeof record.user === 'object' ? (record.user as AcademyStudent) : null,
  }
}

export async function listTrials(sport: SportKey, subscribed?: boolean): Promise<AcademyTrial[]> {
  const [data, groups] = await Promise.all([
    apiFetch<unknown>(`/${sport}/trials${subscribedQuery(subscribed)}`, academyRequest),
    // Названия групп — только для подписи: без них список всё равно нужен.
    listGroups(sport).catch(() => [] as AcademyGroup[]),
  ])
  const groupNames = new Map(
    groups.map((group) => [String(group.group_id ?? group.id), group.group_name]),
  )
  return listFrom<unknown>(data, ['trials', 'results', 'items']).map((trial) =>
    normalizeTrial(trial, groupNames),
  )
}

export async function listStudents(
  sport: SportKey,
  subscribed?: boolean,
  archived = false,
): Promise<AcademyStudent[]> {
  const query = archived ? '?archived=true' : subscribedQuery(subscribed)
  const data = await apiFetch<unknown>(`/${sport}/students${query}`, academyRequest)
  const students = listFrom<unknown>(data, ['students', 'academy_users', 'results', 'items']).map(
    normalizeAcademyUser,
  )
  return archived ? students : students.filter((student) => !student.archived_at)
}

/** Архивных здесь быть не должно ни на одном экране: ни в списках, ни в составе группы. */
export async function listAcademyUsers(groupType?: SportKey): Promise<AcademyUser[]> {
  const data = await apiFetch<unknown>(managerAcademyUsersPath(groupType), academyRequest)
  return listFrom<unknown>(data, ['users', 'academy_users', 'students', 'results', 'items'])
    .map(normalizeAcademyUser)
    .filter((student) => !student.archived_at)
}

// ── Мутации ─────────────────────────────────────────────────────────

/**
 * Отметка «пришёл / не пришёл» после пробного (ТЗ §2.3). Именно эта отметка
 * запускает у бота сообщение родителю, поэтому интерфейс обязан показывать,
 * что именно уйдёт в WhatsApp.
 */
export async function setTrialAttended(
  sport: SportKey,
  trialId: number,
  attended: boolean,
): Promise<AcademyTrial> {
  const data = await apiFetch<unknown>(`/${sport}/trials/${trialId}/attended`, {
    ...academyRequest,
    method: 'PATCH',
    // `attended: false` на чтении неотличим от «не отмечено», поэтому шлём состояние.
    body: JSON.stringify({ attendance_state: attended ? 'attended' : 'missed' }),
  })
  return entityFrom<AcademyTrial>(data, ['trial'])
}

export async function createAcademyUser(values: AcademyUserFormValues): Promise<AcademyUser> {
  const data = await apiFetch<unknown>('/manager/academy_users', {
    ...academyRequest,
    method: 'POST',
    body: JSON.stringify(profilePayload(values)),
  })
  return normalizeAcademyUser(entityFrom<unknown>(data, ['academy_user', 'student', 'user']))
}

export async function updateAcademyUser(
  userId: number,
  values: AcademyUserProfilePatch,
): Promise<AcademyUser> {
  const data = await apiFetch<unknown>(`/manager/academy_users/${encodeURIComponent(userId)}`, {
    ...academyRequest,
    method: 'PATCH',
    body: JSON.stringify(profilePayload(values)),
  })
  return normalizeAcademyUser(entityFrom<unknown>(data, ['academy_user', 'student', 'user']))
}

export async function assignAcademyUser(
  userId: number,
  payload: AssignAcademyUserPayload,
): Promise<AcademyUser> {
  const data = await apiFetch<unknown>(
    `/manager/academy_users/${encodeURIComponent(userId)}/assignment`,
    {
      ...academyRequest,
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return normalizeAcademyUser(entityFrom<unknown>(data, ['academy_user', 'student', 'user']))
}

export async function deassignAcademyUser(userId: number, groupType?: SportKey): Promise<void> {
  const suffix = groupType ? `?group_type=${groupType}` : ''
  await apiFetch<unknown>(
    `/manager/academy_users/${encodeURIComponent(userId)}/assignment${suffix}`,
    {
      ...academyRequest,
      method: 'DELETE',
    },
  )
}

export async function createStudent(
  sport: SportKey,
  values: CreateSportAcademyUserPayload,
): Promise<AcademyStudent> {
  const data = await apiFetch<unknown>(`/${sport}/students`, {
    ...academyRequest,
    method: 'POST',
    body: JSON.stringify({
      ...profilePayload(values),
      assigned_group_id: values.assigned_group_id,
    }),
  })
  return normalizeAcademyUser(entityFrom<unknown>(data, ['student', 'academy_user', 'user']))
}

/** Без `X-API-Key`: правка пишется в журнал, а с ключом автором стал бы сервис. */
export async function updateStudent(
  sport: SportKey,
  studentId: number,
  values: AcademyUserProfilePatch,
): Promise<AcademyStudent> {
  const data = await apiFetch<unknown>(`/${sport}/students/${encodeURIComponent(studentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(profilePayload(values)),
  })
  return normalizeAcademyUser(entityFrom<unknown>(data, ['student', 'academy_user', 'user']))
}

export async function assignStudent(
  sport: SportKey,
  studentId: number,
  payload: AssignAcademyUserPayload,
): Promise<AcademyStudent> {
  const data = await apiFetch<unknown>(
    `/${sport}/students/${encodeURIComponent(studentId)}/assignment`,
    {
      ...academyRequest,
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return normalizeAcademyUser(entityFrom<unknown>(data, ['student', 'academy_user', 'user']))
}

export async function deassignStudent(sport: SportKey, studentId: number): Promise<void> {
  await apiFetch<unknown>(`/${sport}/students/${encodeURIComponent(studentId)}/assignment`, {
    ...academyRequest,
    method: 'DELETE',
  })
}

// Группы правим через /{sport}/groups: туда пускает и админов, и менеджера
// направления, а /manager/academy_groups — только админов (403 у
// football/boxing_manager).

export function updateGroup(
  sport: SportKey,
  groupId: string,
  payload: UpdateGroupPayload,
): Promise<{ ok: boolean; data: { group_id: number } }> {
  return apiFetch<{ ok: boolean; data: { group_id: number } }>(
    `/${sport}/groups/${encodeURIComponent(groupId)}`,
    {
      ...academyRequest,
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
}

export function createGroup(
  sport: SportKey,
  payload: CreateGroupPayload,
): Promise<{ ok: boolean; data: { group_id: number } }> {
  return apiFetch<{ ok: boolean; data: { group_id: number } }>(`/${sport}/groups`, {
    ...academyRequest,
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Мягкое удаление: бэкенд деактивирует группу, а не стирает её. */
export function deleteGroup(sport: SportKey, groupId: string): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/${sport}/groups/${encodeURIComponent(groupId)}`, {
    ...academyRequest,
    method: 'DELETE',
  })
}

// ── Форматирование ──────────────────────────────────────────────────

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

/** Дата в виде «11 апр. 2018 г.»; пустое значение — прочерк. */
export function formatDate(value: string): string {
  if (!value) return '—'

  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) return dateFormat.format(parsed)

  const isoDate = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
  return isoDate || value
}

/** «+7 700 123 45 67» из любого вида записи; непонятное отдаём как есть. */
export function formatPhone(raw: string): string {
  const digits = (raw ?? '').replace(/\D/g, '')
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    return `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`
  }
  return raw || '—'
}

export function phoneDigits(raw: string): string {
  return (raw ?? '').replace(/\D/g, '')
}

export function initials(name: string): string {
  return (name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase()
}

/** Язык переписки родителя: «KZ» / «RU» (бэкенд пишет по-разному). */
export function normalizeLanguage(value: string): 'KZ' | 'RU' | null {
  const upper = (value || '').trim().toUpperCase()
  if (upper.startsWith('KZ') || upper.startsWith('KK')) return 'KZ'
  if (upper.startsWith('RU')) return 'RU'
  return null
}

/** Смена из ТЗ §2.2 в человеческую подпись; неизвестное значение — как есть. */
export function shiftLabel(value?: string | null): string | null {
  if (!value) return null
  const raw = value.trim().toLowerCase()
  if (/таң|утр|morning/.test(raw)) return 'Утро'
  if (/түс|обед|после|after/.test(raw)) return 'После обеда'
  if (/кез|люб|any/.test(raw)) return 'Любая'
  return value
}
