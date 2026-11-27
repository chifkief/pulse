import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
const Context = createContext({ theme: 'dark', toggle: () => {} })
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, set] = useState(localStorage.getItem('pulse-theme') === 'light' ? 'light' : 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  function toggle() {
    const value = theme === 'dark' ? 'light' : 'dark'
    set(value)
    localStorage.setItem('pulse-theme', value)
  }
  return <Context.Provider value={{ theme, toggle }}>{children}</Context.Provider>
}
export const useTheme = () => useContext(Context)
