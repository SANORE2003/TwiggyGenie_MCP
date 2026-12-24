import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ApiError,
  fetchCurrentUser,
  loginUser,
  registerUser,
  updateCurrentUser,
} from '../lib/api.js'
import { AuthContext } from './authContext.js'

const STORAGE_KEY = 'twiggy_genie_auth'

function readStoredAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth)
  const [initializing, setInitializing] = useState(
    () => Boolean(readStoredAuth()?.token),
  )

  const persist = useCallback((next) => {
    if (next) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
    setAuth(next)
  }, [])

  // On first load, verify the stored token with the backend.
  useEffect(() => {
    const stored = readStoredAuth()
    if (!stored?.token) return

    let cancelled = false

    fetchCurrentUser(stored.token)
      .then((data) => {
        if (!cancelled) persist({ token: stored.token, user: data.user })
      })
      .catch((error) => {
        // Only drop the session if the token is truly rejected.
        // Keep it on network errors so a temporarily offline backend
        // does not log the user out.
        if (!cancelled && error instanceof ApiError && error.status === 401) {
          persist(null)
        }
      })
      .finally(() => {
        if (!cancelled) setInitializing(false)
      })

    return () => {
      cancelled = true
    }
  }, [persist])

  const login = useCallback(
    async (credentials) => {
      const data = await loginUser(credentials)
      persist({ token: data.token, user: data.user })
      return data.user
    },
    [persist],
  )

  const register = useCallback(
    async (details) => {
      const data = await registerUser(details)
      persist({ token: data.token, user: data.user })
      return data.user
    },
    [persist],
  )

  const logout = useCallback(() => {
    persist(null)
  }, [persist])

  // Update profile fields (diet, allergens, budget, address, ...) on the server
  // and refresh the stored user so every screen sees the change.
  const updateProfile = useCallback(
    async (details) => {
      const stored = readStoredAuth()
      if (!stored?.token) throw new ApiError('Please log in again.', 401)
      const data = await updateCurrentUser(stored.token, details)
      persist({ token: stored.token, user: data.user })
      return data.user
    },
    [persist],
  )

  const refreshProfile = useCallback(async () => {
    const stored = readStoredAuth()
    if (!stored?.token) return null
    try {
      const data = await fetchCurrentUser(stored.token)
      persist({ token: stored.token, user: data.user })
      return data.user
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) persist(null)
      return null
    }
  }, [persist])

  const value = useMemo(
    () => ({
      user: auth?.user ?? null,
      token: auth?.token ?? null,
      initializing,
      login,
      register,
      logout,
      updateProfile,
      refreshProfile,
    }),
    [auth, initializing, login, register, logout, updateProfile, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
