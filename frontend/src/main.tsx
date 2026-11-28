import React, { lazy, Suspense, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './hooks/useAuth'
import { ThemeProvider } from './hooks/useTheme'
import { I18nProvider, useI18n } from './i18n'
import { Empty, Skeleton, ToastProvider } from './components/ui'
import { AppLayout } from './layouts/AppLayout'
import { Landing } from './pages/Landing'
import { Auth } from './pages/Auth'
import './styles/index.css'
import { updateMetadata } from './seo'

const Dashboard = lazy(() =>
  import('./pages/Dashboard').then((module) => ({ default: module.Dashboard })),
)
const Monitors = lazy(() =>
  import('./pages/Monitors').then((module) => ({ default: module.Monitors })),
)
const MonitorDetail = lazy(() =>
  import('./pages/MonitorDetail').then((module) => ({ default: module.MonitorDetail })),
)
const Incidents = lazy(() =>
  import('./pages/Incidents').then((module) => ({ default: module.Incidents })),
)
const Notifications = lazy(() =>
  import('./pages/Notifications').then((module) => ({ default: module.Notifications })),
)
const Settings = lazy(() =>
  import('./pages/Settings').then((module) => ({ default: module.Settings })),
)
const Admin = lazy(() => import('./pages/Admin').then((module) => ({ default: module.Admin })))

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5000 } } })
function App() {
  const { t, locale } = useI18n(),
    location = useLocation()
  useEffect(() => {
    document.documentElement.lang = locale
    updateMetadata(location.pathname)
    if (location.pathname.startsWith('/app'))
      document.title = `Pulse — ${location.pathname.includes('admin') ? (locale === 'ru' ? 'Управление' : 'Administration') : t(location.pathname.includes('settings') ? 'settings' : location.pathname.includes('incidents') ? 'incidents' : location.pathname.includes('notifications') ? 'notifications' : location.pathname.includes('monitors') ? 'monitors' : 'overview')}`
  }, [locale, location.pathname, t])
  return (
    <Suspense fallback={<Skeleton />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth mode="login" />} />
        <Route path="/register" element={<Auth mode="register" />} />
        <Route path="/app" element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="monitors" element={<Monitors />} />
          <Route path="monitors/:id" element={<MonitorDetail />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<Settings />} />
          <Route path="admin" element={<Admin />} />
        </Route>
        <Route
          path="*"
          element={
            <Empty title={t('notFound')} text={t('notFoundText')}>
              <Link className="button primary" to="/">
                {t('goHome')}
              </Link>
            </Empty>
          }
        />
      </Routes>
    </Suspense>
  )
}
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <BrowserRouter>
                <App />
              </BrowserRouter>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </I18nProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
