import type { UserRole } from '@/types'
import type { SportKey } from './academy'
import type { BotType } from './customer'

export type AppPermission =
  | 'arena'
  | 'academy'
  | 'academyUsers'
  | 'academyPayments'
  | 'academyAdmin'
  | 'botContent'
  | 'agentTest'
  | 'history'
  | 'workers'
  | 'reports'
  | 'settings'
  | 'sportSwitcher'
  | 'botHandoff'
  | 'globalBotSetting'
  | 'bookingRefund'
  | 'bookingReopen'
  | 'fsDopsy'

const ADMIN_ROLES = new Set<UserRole>(['super_admin', 'admin', 'manager'])
const ARENA_ROLES = new Set<UserRole>(['super_admin', 'admin', 'manager', 'arena_manager'])
const ACADEMY_ROLES = new Set<UserRole>([
  'super_admin',
  'admin',
  'manager',
  'boxing_manager',
  'football_manager',
])

export function roleOf(value?: string | null): UserRole {
  return (value || 'client') as UserRole
}

export function fixedSportForRole(role: UserRole | string | null | undefined): SportKey | null {
  if (role === 'boxing_manager') return 'boxing'
  if (role === 'football_manager') return 'football'
  return null
}

export function hasPermission(
  roleValue: UserRole | string | null | undefined,
  permission: AppPermission,
): boolean {
  const role = roleOf(roleValue)

  if (role === 'super_admin') return true

  switch (permission) {
    case 'arena':
      return ARENA_ROLES.has(role)
    case 'academy':
      return ACADEMY_ROLES.has(role)
    case 'academyUsers':
      // Кросс-спортивный список — виден только тем, кто не привязан к одному
      // направлению (football_manager/boxing_manager видят своих учеников на
      // /{sport}/students и не нуждаются в общем списке).
      return role === 'admin' || role === 'manager'
    case 'academyPayments':
      return role === 'admin' || role === 'manager'
    case 'academyAdmin':
      // Отмена абонемента, справочники и ручная дата начала — только ADMIN и SUPER_ADMIN.
      return role === 'admin'
    case 'agentTest':
      // Тестовая консоль агентов — админы и менеджеры.
      return ADMIN_ROLES.has(role)
    case 'botContent':
      return false
    case 'history':
      return role === 'admin' || role === 'manager' || role === 'arena_manager'
    case 'workers':
    case 'reports':
    case 'settings':
      return false
    case 'sportSwitcher':
      return role === 'admin' || role === 'manager'
    case 'globalBotSetting':
      // Глобальный выключатель бота (страница клиентов) — админы, менеджеры и менеджеры арены.
      return ARENA_ROLES.has(role)
    case 'bookingRefund':
      // Возвраты по броням — как REFUND_ROLES на бэкенде.
      return role === 'admin' || role === 'arena_manager'
    case 'bookingReopen':
      // Открыть закрытую бронь и снять отметку об авансе.
      return role === 'admin'
    case 'fsDopsy':
      // Создать внутреннюю бронь FS Dopsy — остальным бэкенд отвечает 403.
      return role === 'admin' || role === 'arena_manager'
    case 'botHandoff':
      // /bot-status/{phone}/pause|resume — бэкенд пускает только admin и arena_manager.
      return role === 'admin' || role === 'arena_manager'
  }
}

// Как BOT_SWITCH_ROLES на бэкенде: менеджер включает/выключает только своего бота.
const OWN_BOT: Partial<Record<UserRole, BotType>> = {
  arena_manager: 'arena',
  football_manager: 'football_academy',
  boxing_manager: 'boxing_academy',
}

export function canSwitchBot(
  roleValue: UserRole | string | null | undefined,
  botType: BotType,
): boolean {
  const role = roleOf(roleValue)
  return role === 'super_admin' || role === 'admin' || OWN_BOT[role] === botType
}

export function canAccessSport(
  roleValue: UserRole | string | null | undefined,
  sport: SportKey,
): boolean {
  const role = roleOf(roleValue)
  const fixedSport = fixedSportForRole(role)
  if (fixedSport) return fixedSport === sport
  return hasPermission(role, 'academy')
}

export function defaultPathForRole(roleValue: UserRole | string | null | undefined): string {
  const role = roleOf(roleValue)
  if (role === 'boxing_manager') return '/boxing'
  if (role === 'football_manager') return '/football'
  if (role === 'client') return '/'
  return '/dashboard'
}

export function permittedAcademySports(
  roleValue: UserRole | string | null | undefined,
): SportKey[] {
  const fixedSport = fixedSportForRole(roleValue)
  if (fixedSport) return [fixedSport]
  return hasPermission(roleValue, 'academy') ? ['football', 'boxing'] : []
}
