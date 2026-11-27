import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Activity, ShieldCheck } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useI18n } from '../i18n'
import { ErrorBox, Logo, Skeleton } from '../components/ui'

export function Auth({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useI18n(),
    { user, loading, authenticate } = useAuth(),
    navigate = useNavigate()
  const [error, setError] = useState<unknown>(null)
  const isRegister = mode === 'register'
  const schema = z
    .object({
      email: z.email(t('invalidEmail')),
      password: z.string().min(10, t('passwordHint')).max(128),
      name: z.string(),
      confirm: z.string(),
    })
    .refine((data) => !isRegister || data.password === data.confirm, {
      message: t('passwordMismatch'),
      path: ['confirm'],
    })
    .refine((data) => !isRegister || !!data.name.trim(), { message: t('required'), path: ['name'] })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', confirm: '' },
  })
  if (loading)
    return (
      <div className="boot">
        <Skeleton />
      </div>
    )
  if (user) return <Navigate to="/app" replace />
  return (
    <div className="auth-page">
      <div className="auth-brand">
        <Logo />
        <div className="auth-message">
          <Activity size={72} strokeWidth={1} />
          <h1>{t('tagline')}</h1>
          <p>{t('heroText')}</p>
        </div>
        <small>
          <ShieldCheck size={15} />
          {t('noFake')}
        </small>
      </div>
      <main className="auth-main">
        <Link className="auth-home" to="/">
          Pulse / {t('goHome')}
        </Link>
        <div className="auth-card">
          <h1>{t(isRegister ? 'createAccount' : 'welcomeBack')}</h1>
          <p className="muted">{t(isRegister ? 'registerHint' : 'loginHint')}</p>
          <form
            className="form"
            onSubmit={handleSubmit(async (data) => {
              setError(null)
              try {
                await authenticate(mode, data)
                navigate('/app')
              } catch (e) {
                setError(e)
              }
            })}
          >
            {isRegister && (
              <label>
                {t('name')}
                <input autoComplete="name" maxLength={80} {...register('name')} />
                {errors.name && <small className="field-error">{errors.name.message}</small>}
              </label>
            )}
            <label>
              {t('email')}
              <input type="email" autoComplete="email" {...register('email')} />
              {errors.email && <small className="field-error">{errors.email.message}</small>}
            </label>
            <label>
              {t('password')}
              <input
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                maxLength={128}
                {...register('password')}
              />
              {errors.password && <small className="field-error">{errors.password.message}</small>}
            </label>
            {isRegister && (
              <label>
                {t('confirmPassword')}
                <input type="password" autoComplete="new-password" {...register('confirm')} />
                {errors.confirm && <small className="field-error">{errors.confirm.message}</small>}
              </label>
            )}
            {!!error && <ErrorBox error={error} />}
            <button className="button primary" disabled={isSubmitting}>
              {t(isSubmitting ? 'loading' : isRegister ? 'createAccount' : 'signIn')}
            </button>
          </form>
          <p className="auth-switch">
            {t(isRegister ? 'alreadyAccount' : 'noAccount')}{' '}
            <Link to={isRegister ? '/login' : '/register'}>
              {t(isRegister ? 'signIn' : 'getStarted')}
            </Link>
          </p>
          {!isRegister && <small className="muted">{t('passwordReset')}</small>}
        </div>
      </main>
    </div>
  )
}
