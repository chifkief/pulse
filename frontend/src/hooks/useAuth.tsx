import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, json, setCsrf, ApiError } from '../services/api'
import type { User } from '../types'

type Auth = {
  user: User | null
  loading: boolean
  error: Error | null
  refresh: () => Promise<void>
  authenticate: (mode: string, data: unknown) => Promise<void>
  logout: () => Promise<void>
}
const Context = createContext<Auth>(null!)
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const client = useQueryClient()
  async function refresh() {
    setLoading(true)
    setError(null)
    try {
      const result = await api<{ user: User; csrf: string }>('/auth/me')
      setUser(result.user)
      setCsrf(result.csrf)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) setError(e as Error)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    const initial = new AbortController()
    api<{ user: User; csrf: string }>('/auth/me', { signal: initial.signal })
      .then((result) => {
        if (!initial.signal.aborted) {
          setUser(result.user)
          setCsrf(result.csrf)
        }
      })
      .catch((e) => {
        if (!initial.signal.aborted && !(e instanceof ApiError && e.status === 401))
          setError(e as Error)
      })
      .finally(() => {
        if (!initial.signal.aborted) setLoading(false)
      })
    const expire = () => {
      setUser(null)
      setCsrf('')
      client.clear()
    }
    window.addEventListener('pulse-session-expired', expire)
    return () => {
      initial.abort()
      window.removeEventListener('pulse-session-expired', expire)
    }
    // Session initialization runs once; user mutations explicitly refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  async function authenticate(mode: string, data: unknown) {
    const result = await api<{ user: User; csrf: string }>(`/auth/${mode}`, json('POST', data))
    client.clear()
    setCsrf(result.csrf)
    setUser(result.user)
  }
  async function logout() {
    await api('/auth/logout', json('POST'))
    setUser(null)
    setCsrf('')
    client.clear()
  }
  return (
    <Context.Provider value={{ user, loading, error, refresh, authenticate, logout }}>
      {children}
    </Context.Provider>
  )
}
export const useAuth = () => useContext(Context)
