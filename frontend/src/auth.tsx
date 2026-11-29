import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { authApi, setAccessToken, setAuthenticationFailureHandler, type AuthUser, type AuthenticationResponse, type UserProfileInput } from './authClient'

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (input: { firstName: string; lastName: string; email: string; password: string }) => Promise<void>
  restore: () => Promise<boolean>
  logout: () => Promise<void>
  logoutAll: () => Promise<void>
  updateProfile: (input: UserProfileInput, photoFile?: File) => Promise<void>
  requestPasswordChange: (currentPassword?: string) => Promise<void>
  deleteProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setLoading] = useState(true)

  const acceptAuthentication = useCallback((response: AuthenticationResponse) => {
    setAccessToken(response.accessToken)
    setUser(response.user)
  }, [])

  const restore = useCallback(async () => {
    try {
      await authApi.refresh()
      setUser(await authApi.me())
      return true
    } catch {
      setAccessToken(null)
      setUser(null)
      return false
    }
  }, [])

  useEffect(() => {
    let active = true
    setAuthenticationFailureHandler(() => {
      if (!active) return
      setUser(null)
    })
    void restore().finally(() => { if (active) setLoading(false) })
    return () => { active = false; setAuthenticationFailureHandler(null) }
  }, [restore])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    isAuthenticated: user !== null,
    isLoading,
    login: async (email, password) => acceptAuthentication(await authApi.login({ email, password })),
    register: async (input) => { await authApi.register(input) },
    restore,
    logout: async () => {
      try { await authApi.logout() } finally { setUser(null) }
    },
    logoutAll: async () => {
      try { await authApi.logoutAll() } finally { setUser(null) }
    },
    updateProfile: async (input, photoFile) => {
      const photoUrl = photoFile ? (await authApi.uploadProfilePhoto(photoFile)).photoUrl : input.photoUrl
      setUser(await authApi.updateProfile({ ...input, photoUrl }))
    },
    requestPasswordChange: async (currentPassword) => { await authApi.requestPasswordChange(currentPassword) },
    deleteProfile: async () => {
      try { await authApi.deleteProfile() } finally { setUser(null) }
    },
  }), [acceptAuthentication, isLoading, restore, user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}

export function navigate(path: string, replace = false, state: Record<string, unknown> | null = null) {
  if (replace) window.history.replaceState(state, '', path)
  else window.history.pushState(state, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function safeReturnTarget(value: string | null): string {
  if (!value?.startsWith('/') || /^\/[\/\\]/.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return '/'
  const target = new URL(value, window.location.origin)
  return target.origin === window.location.origin ? `${target.pathname}${target.search}${target.hash}` : '/'
}
