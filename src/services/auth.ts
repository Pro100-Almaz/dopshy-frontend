import type { User, UserPermissions, UserRole } from '@/types'
import { apiFetch } from './api'

interface LoginPayload {
  email: string
  password: string
}

interface LoginResponse {
  user: User
  token: string
}

/** Shape returned by the backend's POST /api/auth/signin (camelCase-aliased). */
interface AuthorizedAccount {
  token: string
  username: string
  email: string
  role: string
  isVerified: boolean
  isActive: boolean
  isLoggedIn: boolean
  createdAt: string
  updatedAt: string | null
  permissions?: Partial<UserPermissions>
}

interface SigninResponse {
  id: number
  authorizedAccount: AuthorizedAccount
}

function permissionsOf(account?: Pick<AuthorizedAccount, 'permissions'>): UserPermissions {
  return { canManageSubscriptionTerms: account?.permissions?.canManageSubscriptionTerms === true }
}

async function delay(ms = 400) {
  return new Promise((r) => setTimeout(r, ms))
}

export const authService = {
  /** POST /auth/signin */
  async login(payload: LoginPayload): Promise<LoginResponse> {
    if (!payload.email || !payload.password) {
      throw new Error('Email и пароль обязательны')
    }
    // Only send the fields the backend expects — extra props (role, remember)
    // are frontend-only and must not leak into the request body.
    const data = await apiFetch<SigninResponse>('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email: payload.email, password: payload.password }),
    })

    // NB: token persistence is owned by the auth store (raw string, honouring
    // "remember me"). Do not write dopsy_token here — a JSON.stringify'd copy in
    // localStorage would shadow the store's value and send `Bearer "<token>"`.

    // Backend returns { id, authorizedAccount }; adapt it to { user, token }.
    const account = data.authorizedAccount
    return {
      token: account.token,
      user: {
        id: String(data.id),
        name: account.username,
        email: account.email,
        role: account.role as UserRole,
        permissions: permissionsOf(account),
      },
    }
  },

  /** GET /accounts/me — права могли поменять уже после входа. */
  async getPermissions(): Promise<UserPermissions> {
    const data = await apiFetch<AuthorizedAccount | SigninResponse>('/accounts/me', {
      skipSessionExpiredRedirect: true,
    })
    return permissionsOf('authorizedAccount' in data ? data.authorizedAccount : data)
  },

  /** POST /auth/forgot-password — stub */
  async forgotPassword(email: string): Promise<{ message: string }> {
    await delay()
    return { message: `Ссылка для сброса отправлена на ${email}` }
  },

  /** POST /auth/reset-password — stub */
  async resetPassword(_token: string, _password: string): Promise<{ message: string }> {
    await delay()
    return { message: 'Пароль успешно сброшен' }
  },
}
