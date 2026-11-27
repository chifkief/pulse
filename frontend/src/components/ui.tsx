import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, AlertCircle, Check, Inbox, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError } from '../services/api'
import { useI18n, type Key } from '../i18n'
import type { Status } from '../types'

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Pulse">
      <span className="logo-mark">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M7 21h7l4-11 5 21 4-10h6" />
        </svg>
      </span>
      pulse<span className="logo-dot">.</span>
    </Link>
  )
}
export function StatusBadge({ status }: { status: Status }) {
  const { t } = useI18n()
  return (
    <span className={`badge ${status.toLowerCase()}`}>
      <span />
      {t(status)}
    </span>
  )
}
export function Empty({
  title,
  text,
  children,
  icon = 'inbox',
}: {
  title: string
  text?: string
  children?: ReactNode
  icon?: string
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon === 'pulse' ? <Activity /> : <Inbox />}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  )
}
export function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true">
      <div />
      <div />
      <div />
    </div>
  )
}
export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useI18n()
  const keys: Key[] = [
    'auth_busy',
    'invalid_credentials',
    'email_unavailable',
    'session_expired',
    'network_error',
    'validation_error',
    'rate_limited',
    'monitor_limit',
    'check_cooldown',
    'monitor_paused',
    'origin_rejected',
    'csrf_rejected',
    'server_error',
    'invalid_password',
  ]
  const key =
    error instanceof ApiError && keys.includes(error.code as Key) ? (error.code as Key) : 'error'
  return (
    <div className="error-box" role="alert">
      <AlertCircle size={18} />
      <span>{t(key)}</span>
      {retry && (
        <button className="button small" onClick={retry}>
          {t('retry')}
        </button>
      )}
    </div>
  )
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { t } = useI18n()
  useEffect(() => {
    const previous = document.activeElement as HTMLElement
    const focusables = () =>
      Array.from(
        ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,a[href]') ??
          [],
      )
    focusables()[0]?.focus()
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'Tab') {
        const list = focusables(),
          first = list[0],
          last = list[list.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', keyboard)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', keyboard)
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [onClose])
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
      >
        <div className="modal-header">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label={t('close')}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
const ToastContext = createContext<(message: string) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, set] = useState('')
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => set(''), 4500)
    return () => clearTimeout(timer)
  }, [message])
  return (
    <ToastContext.Provider value={set}>
      {children}
      {message && (
        <div className="toast" role="status">
          <Check size={18} />
          {message}
          <button className="icon-button" aria-label="×" onClick={() => set('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  )
}
export const useToast = () => useContext(ToastContext)
export function Pagination({
  page,
  total,
  size,
  onPage,
}: {
  page: number
  total: number
  size: number
  onPage: (value: number) => void
}) {
  const { t } = useI18n()
  if (total <= size) return null
  return (
    <div className="pagination">
      <button className="button small" disabled={page === 1} onClick={() => onPage(page - 1)}>
        {t('previous')}
      </button>
      <span>
        {t('page')} {page} / {Math.ceil(total / size)}
      </span>
      <button
        className="button small"
        disabled={page * size >= total}
        onClick={() => onPage(page + 1)}
      >
        {t('next')}
      </button>
    </div>
  )
}
