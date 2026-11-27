import { useState } from 'react'
import {
  Activity,
  Bell,
  CircleAlert,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react'
import { NavLink, Navigate, Outlet } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../hooks/useTheme'
import { useI18n, type Key } from '../i18n'
import { api } from '../services/api'
import { ErrorBox, Logo, Skeleton } from '../components/ui'

export function AppLayout() {
  const { user, loading, error, refresh, logout } = useAuth(),
    { t, locale } = useI18n(),
    { theme, toggle } = useTheme()
  const [menu, setMenu] = useState(false),
    [logoutError, setLogoutError] = useState<unknown>(null)
  const notices = useQuery({
    queryKey: ['unread'],
    queryFn: () => api<{ unread: number }>('/notifications'),
    enabled: !!user,
    refetchInterval: 10000,
  })
  if (loading)
    return (
      <main className="boot">
        <Logo />
        <Skeleton />
      </main>
    )
  if (error)
    return (
      <main className="boot">
        <Logo />
        <ErrorBox error={error} retry={() => void refresh()} />
      </main>
    )
  if (!user) return <Navigate to="/login" replace />
  const links: [string, Key, typeof Activity][] = [
    ['/app', 'overview', LayoutDashboard],
    ['/app/monitors', 'monitors', Activity],
    ['/app/incidents', 'incidents', CircleAlert],
    ['/app/notifications', 'notifications', Bell],
    ['/app/settings', 'settings', Settings],
  ]
  return (
    <div className="app-shell">
      <header className="mobile-header">
        <Logo />
        <button className="icon-button" onClick={() => setMenu(!menu)} aria-label={t('openMenu')}>
          {menu ? <X /> : <Menu />}
        </button>
      </header>
      {menu && <div className="sidebar-shade" onClick={() => setMenu(false)} />}
      <aside className={`sidebar ${menu ? 'visible' : ''}`}>
        <Logo />
        <div className="workspace">
          <span className="workspace-symbol">P</span>
          <div>
            <strong>{t('personalWorkspace')}</strong>
            <small>{t('workspace')}</small>
          </div>
        </div>
        <nav aria-label={t('workspace')}>
          {user.is_admin && (
            <NavLink to="/app/admin" onClick={() => setMenu(false)}>
              <ShieldCheck size={18} />
              {locale === 'ru' ? 'Управление' : 'Administration'}
            </NavLink>
          )}
          {links.map(([path, key, Icon]) => (
            <NavLink key={path} to={path} end={path === '/app'} onClick={() => setMenu(false)}>
              <Icon size={18} />
              {t(key)}
              {key === 'notifications' && !!notices.data?.unread && (
                <span className="nav-count">{notices.data.unread}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p className="sidebar-note">{t('noFake')}</p>
          <button className="theme-button" onClick={toggle}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}{' '}
            {t(theme === 'dark' ? 'light' : 'dark')}
          </button>
          <div className="account">
            <span className="avatar">{user.name.slice(0, 2).toUpperCase()}</span>
            <div>
              <strong>{user.name}</strong>
              <small>{user.email}</small>
            </div>
            <button
              className="icon-button"
              aria-label={t('signOut')}
              onClick={() => void logout().catch(setLogoutError)}
            >
              <LogOut size={17} />
            </button>
          </div>
          {!!logoutError && <ErrorBox error={logoutError} />}
        </div>
      </aside>
      <main className="app-main">
        <div className="topbar">
          <span>
            Pulse <span className="crumb">/</span> {t('personalWorkspace')}
          </span>
          <span className="refresh-note">
            <RefreshIcon />
            {t('live')}
          </span>
        </div>
        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
function RefreshIcon() {
  return <span className="refresh-dot" />
}
