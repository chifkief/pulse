import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Globe2, Moon, Sun } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../hooks/useTheme'
import { useI18n } from '../i18n'
import { api, json } from '../services/api'
import type { Preferences } from '../types'
import { ErrorBox, Skeleton, useToast } from '../components/ui'

export function Settings() {
  const { t, locale, setLocale } = useI18n(),
    { theme, toggle } = useTheme(),
    { user, refresh } = useAuth(),
    toast = useToast(),
    client = useQueryClient()
  const [profileName, setProfileName] = useState(user?.name ?? ''),
    [telegramLink, setTelegramLink] = useState('')
  const profile = useMutation({
    mutationFn: () => api('/users/me', json('PATCH', { name: profileName })),
    onSuccess: () => {
      toast(t('saved'))
      void refresh()
    },
  })
  const preferences = useQuery({
    queryKey: ['preferences'],
    queryFn: () => api<Preferences>('/notifications/settings'),
  })
  const savePreferences = useMutation({
    mutationFn: (data: Preferences) => api('/notifications/settings', json('PUT', data)),
    onSuccess: () => {
      toast(t('saved'))
      void client.invalidateQueries({ queryKey: ['preferences'] })
    },
  })
  const telegram = useQuery({
    queryKey: ['telegram'],
    queryFn: () => api<{ configured: boolean; connected: boolean }>('/integrations/telegram'),
    refetchInterval: 10000,
  })
  const connect = useMutation({
    mutationFn: () => api<{ url: string }>('/integrations/telegram/link', json('POST')),
    onSuccess: (data) => setTelegramLink(data.url),
  })
  const disconnect = useMutation({
    mutationFn: () => api('/integrations/telegram', json('DELETE')),
    onSuccess: () => {
      setTelegramLink('')
      void telegram.refetch()
      toast(t('saved'))
    },
  })
  const passwordSchema = z
    .object({
      current_password: z.string().min(1, t('required')),
      new_password: z.string().min(10, t('passwordHint')).max(128),
      confirm: z.string(),
    })
    .refine((data) => data.new_password === data.confirm, {
      message: t('passwordMismatch'),
      path: ['confirm'],
    })
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) })
  const password = useMutation({
    mutationFn: (data: z.infer<typeof passwordSchema>) =>
      api('/users/password', json('POST', data)),
    onSuccess: () => {
      reset()
      toast(t('passwordChanged'))
    },
  })
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{t('settings')}</h1>
          <p>{t('settingsText')}</p>
        </div>
      </header>
      <div className="settings-grid">
        <section className="panel settings-section">
          <h2>{t('profile')}</h2>
          <p>{t('profileHint')}</p>
          <p>
            <small>
              ID: <code>{user?.id}</code>
            </small>
          </p>
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault()
              profile.mutate()
            }}
          >
            <label>
              {t('name')}
              <input
                required
                maxLength={80}
                value={profileName}
                onChange={(event) => setProfileName(event.target.value)}
              />
            </label>
            <label>
              {t('email')}
              <input value={user?.email ?? ''} readOnly />
            </label>
            {profile.error && <ErrorBox error={profile.error} />}
            <button className="button primary" disabled={profile.isPending || !profileName.trim()}>
              {t('saveChanges')}
            </button>
          </form>
        </section>
        <section className="panel settings-section">
          <h2>{t('theme')}</h2>
          <div className="theme-options">
            <button
              className={`theme-option ${theme === 'dark' ? 'selected' : ''}`}
              onClick={() => {
                if (theme !== 'dark') toggle()
              }}
            >
              <Moon size={22} />
              {t('dark')}
            </button>
            <button
              className={`theme-option ${theme === 'light' ? 'selected' : ''}`}
              onClick={() => {
                if (theme !== 'light') toggle()
              }}
            >
              <Sun size={22} />
              {t('light')}
            </button>
          </div>
          <label className="language-setting">
            <Globe2 size={17} />
            {t('language')}
            <select
              value={locale}
              onChange={(event) => setLocale(event.target.value)}
              aria-label={t('language')}
            >
              <option value="en">English</option>
              <option value="ru">Русский</option>
            </select>
          </label>
        </section>
        <section className="panel settings-section">
          <h2>{t('security')}</h2>
          <form className="form" onSubmit={handleSubmit((data) => password.mutate(data))}>
            <label>
              {t('currentPassword')}
              <input
                type="password"
                autoComplete="current-password"
                {...register('current_password')}
              />
              {errors.current_password && (
                <small className="field-error">{errors.current_password.message}</small>
              )}
            </label>
            <label>
              {t('newPassword')}
              <input type="password" autoComplete="new-password" {...register('new_password')} />
              {errors.new_password && (
                <small className="field-error">{errors.new_password.message}</small>
              )}
            </label>
            <label>
              {t('confirmPassword')}
              <input type="password" autoComplete="new-password" {...register('confirm')} />
              {errors.confirm && <small className="field-error">{errors.confirm.message}</small>}
            </label>
            {password.error && <ErrorBox error={password.error} />}
            <button className="button" disabled={password.isPending}>
              {t('changePassword')}
            </button>
          </form>
        </section>
        <div className="settings-stack">
          <section className="panel settings-section">
            <h2>{t('preferences')}</h2>
            <p>{t('preferencesHint')}</p>
            {preferences.isPending ? (
              <Skeleton />
            ) : preferences.error ? (
              <ErrorBox error={preferences.error} retry={() => void preferences.refetch()} />
            ) : (
              preferences.data && (
                <div className="preference-list">
                  {(['down', 'recovered', 'created', 'configuration'] as const).map((key) => (
                    <label className="switch-row" key={key}>
                      {t(key === 'down' ? 'downNotice' : key)}
                      <input
                        type="checkbox"
                        role="switch"
                        checked={preferences.data[key]}
                        disabled={savePreferences.isPending}
                        onChange={(event) =>
                          savePreferences.mutate({
                            ...preferences.data!,
                            [key]: event.target.checked,
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              )
            )}
            {savePreferences.error && <ErrorBox error={savePreferences.error} />}
          </section>
          <section className="panel settings-section">
            <div className="integration-heading">
              <h2>{t('telegram')}</h2>
              <span className="badge">
                {t(
                  !telegram.data?.configured
                    ? 'notConfigured'
                    : telegram.data.connected
                      ? 'connected'
                      : 'notConnected',
                )}
              </span>
            </div>
            <p>{t('telegramHint')}</p>
            {telegram.isPending ? (
              <Skeleton />
            ) : telegram.error ? (
              <ErrorBox error={telegram.error} retry={() => void telegram.refetch()} />
            ) : !telegram.data?.configured ? (
              <div className="integration-unavailable">{t('telegramUnavailable')}</div>
            ) : telegram.data.connected ? (
              <button
                className="button"
                disabled={disconnect.isPending}
                onClick={() => disconnect.mutate()}
              >
                {t('disconnect')}
              </button>
            ) : (
              <button
                className="button"
                disabled={connect.isPending}
                onClick={() => connect.mutate()}
              >
                {t('connectTelegram')}
              </button>
            )}
            {telegramLink && !telegram.data?.connected && (
              <p>
                <a className="text-link" href={telegramLink} target="_blank" rel="noreferrer">
                  {t('openTelegram')}
                </a>
                <small className="block muted">{t('linkExpires')}</small>
              </p>
            )}
            {(connect.error || disconnect.error) && (
              <ErrorBox error={connect.error || disconnect.error} />
            )}
          </section>
        </div>
      </div>
    </>
  )
}
