import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { User } from '@/types'
import { authService } from '@/services/auth'
import { canManageSubscriptionTerms, hasPermission, roleOf } from '@/services/rbac'
import router from '@/router'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const token = ref<string | null>(
    localStorage.getItem('dopsy_token') || sessionStorage.getItem('dopsy_token'),
  )
  const loading = ref(false)
  const error = ref('')

  const isAuthenticated = computed(() => !!token.value)

  /**
   * Сотрудник арены (админ / супер-админ / менеджер). Только им видны служебные
   * данные броней — имя и телефон клиента, заметки, статус оплаты. Публичный
   * клиент и аноним видят занятые слоты обезличенно.
   */
  const isStaff = computed(
    () =>
      isAuthenticated.value &&
      (hasPermission(user.value?.role, 'arena') || hasPermission(user.value?.role, 'academy')),
  )
  const role = computed(() => roleOf(user.value?.role))

  /** Админ академии: подтверждает оплату, ведёт справочники. */
  const isAcademyAdmin = computed(() => hasPermission(user.value?.role, 'academyAdmin'))
  const canManageTerms = computed(() => canManageSubscriptionTerms(user.value))

  // Restore user from storage on init
  const stored = localStorage.getItem('dopsy_user') || sessionStorage.getItem('dopsy_user')
  if (stored && token.value) {
    try {
      user.value = JSON.parse(stored)
    } catch {
      /* ignore */
    }
  }

  async function login(credentials: {
    email: string
    password: string
    remember?: boolean
  }) {
    loading.value = true
    error.value = ''
    try {
      const res = await authService.login({
        email: credentials.email,
        password: credentials.password,
      })
      user.value = res.user
      token.value = res.token

      // Clear both storages first so a stale token in the *other* storage can't shadow this one (readers check localStorage before sessionStorage).
      localStorage.removeItem('dopsy_token')
      localStorage.removeItem('dopsy_user')
      sessionStorage.removeItem('dopsy_token')
      sessionStorage.removeItem('dopsy_user')

      const storage = credentials.remember ? localStorage : sessionStorage
      storage.setItem('dopsy_token', res.token)
      storage.setItem('dopsy_user', JSON.stringify(res.user))
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Не удалось войти'
      throw e
    } finally {
      loading.value = false
    }
  }

  /** Перечитать права: админ мог выдать или забрать их, пока менеджер в системе. */
  async function refreshPermissions() {
    if (!user.value) return
    try {
      const permissions = await authService.getPermissions()
      if (!user.value) return
      user.value = { ...user.value, permissions }
      const storage = localStorage.getItem('dopsy_user') ? localStorage : sessionStorage
      storage.setItem('dopsy_user', JSON.stringify(user.value))
    } catch {
      /* остаются права из входа; сервер всё равно проверит их сам */
    }
  }

  function logout() {
    user.value = null
    token.value = null
    localStorage.removeItem('dopsy_token')
    localStorage.removeItem('dopsy_user')
    sessionStorage.removeItem('dopsy_token')
    sessionStorage.removeItem('dopsy_user')
    router.push('/login')
  }

  return {
    user,
    token,
    role,
    isAuthenticated,
    isStaff,
    isAcademyAdmin,
    canManageTerms,
    loading,
    error,
    login,
    logout,
    refreshPermissions,
  }
})
