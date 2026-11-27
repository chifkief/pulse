import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../hooks/useAuth'
import { useI18n } from '../i18n'
import { api, json, ApiError } from '../services/api'
import { Empty, ErrorBox, Skeleton } from '../components/ui'

type Page<T> = { items: T[]; total: number; page_size: number }
type Member = { id: string; name: string; email: string; created_at: string; monitors: number }
type Monitor = {
  id: string
  name: string
  url: string
  email: string
  paused: boolean
  status: string
}
type Audit = { id: string; action: string; target_id: string; created_at: string }
type Summary = {
  users: number
  monitors: number
  paused: number
  open_incidents: number
  checks_24h: number
  last_check_at: string | null
}

export function Admin() {
  const { user } = useAuth(),
    { locale } = useI18n(),
    client = useQueryClient()
  const ru = locale === 'ru',
    allowed = !!user?.is_admin
  const [userPage, setUserPage] = useState(1),
    [monitorPage, setMonitorPage] = useState(1)
  const [selected, setSelected] = useState<Monitor | null>(null),
    [password, setPassword] = useState('')
  const summary = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => api<Summary>('/admin/overview'),
    enabled: allowed,
    refetchInterval: 15000,
  })
  const users = useQuery({
    queryKey: ['admin', 'users', userPage],
    queryFn: () => api<Page<Member>>(`/admin/users?page=${userPage}`),
    enabled: allowed,
  })
  const monitors = useQuery({
    queryKey: ['admin', 'monitors', monitorPage],
    queryFn: () => api<Page<Monitor>>(`/admin/monitors?page=${monitorPage}`),
    enabled: allowed,
    refetchInterval: 15000,
  })
  const audit = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: () => api<Audit[]>('/admin/audit'),
    enabled: allowed,
  })
  const action = useMutation({
    mutationFn: (data: { id: string; paused: boolean; password: string }) =>
      api(
        `/admin/monitors/${data.id}/pause`,
        json('POST', { paused: data.paused, password: data.password }),
      ),
    onSuccess: () => {
      setSelected(null)
      void client.invalidateQueries({ queryKey: ['admin'] })
    },
    onSettled: () => setPassword(''),
  })
  if (!allowed)
    return (
      <Empty
        title={ru ? 'Доступ только владельцу' : 'Owner access only'}
        text={
          ru
            ? 'У этого аккаунта нет прав управления сервисом.'
            : 'This account cannot administer this service.'
        }
      />
    )
  if (summary.isPending) return <Skeleton />
  const error = summary.error || users.error || monitors.error || audit.error
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{ru ? 'Управление Pulse' : 'Pulse administration'}</h1>
          <p>
            {ru
              ? 'Пользователи, состояние сервиса и журнал действий владельца.'
              : 'Users, service health and owner activity.'}
          </p>
        </div>
      </header>
      {!!error && <ErrorBox error={error} />}
      {summary.data && (
        <section className="panel settings-section admin-summary">
          {[
            [ru ? 'Пользователи' : 'Users', summary.data.users],
            [ru ? 'Мониторы' : 'Monitors', summary.data.monitors],
            [ru ? 'На паузе' : 'Paused', summary.data.paused],
            [ru ? 'Открытые инциденты' : 'Open incidents', summary.data.open_incidents],
            [ru ? 'Проверки за 24 часа' : 'Checks in 24 hours', summary.data.checks_24h],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <h2>{value}</h2>
            </div>
          ))}
          <p>
            {ru ? 'Последняя проверка: ' : 'Last check: '}
            {summary.data.last_check_at
              ? new Date(summary.data.last_check_at).toLocaleString(locale)
              : '—'}
          </p>
        </section>
      )}
      <section className="panel settings-section">
        <h2>{ru ? 'Пользователи' : 'Users'}</h2>
        <div className="admin-table">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>{ru ? 'Имя' : 'Name'}</th>
                <th>{ru ? 'Мониторы' : 'Monitors'}</th>
                <th>{ru ? 'Регистрация' : 'Registered'}</th>
              </tr>
            </thead>
            <tbody>
              {users.data?.items.map((item) => (
                <tr key={item.id}>
                  <td>{item.email}</td>
                  <td>{item.name}</td>
                  <td>{item.monitors}</td>
                  <td>{new Date(item.created_at).toLocaleDateString(locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={userPage} total={users.data?.total ?? 0} change={setUserPage} ru={ru} />
      </section>
      <section className="panel settings-section">
        <h2>{ru ? 'Все мониторы' : 'All monitors'}</h2>
        <div className="admin-table">
          <table>
            <thead>
              <tr>
                <th>{ru ? 'Название / адрес' : 'Name / URL'}</th>
                <th>{ru ? 'Владелец' : 'Owner'}</th>
                <th>{ru ? 'Состояние' : 'Status'}</th>
                <th>{ru ? 'Действие' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {monitors.data?.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <br />
                    <small>{item.url}</small>
                  </td>
                  <td>{item.email}</td>
                  <td>{item.paused ? (ru ? 'Пауза' : 'Paused') : item.status}</td>
                  <td>
                    <button
                      className="button"
                      disabled={action.isPending}
                      onClick={() => {
                        setSelected(item)
                        setPassword('')
                        action.reset()
                      }}
                    >
                      {item.paused
                        ? ru
                          ? 'Возобновить'
                          : 'Resume'
                        : ru
                          ? 'Приостановить'
                          : 'Pause'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          page={monitorPage}
          total={monitors.data?.total ?? 0}
          change={setMonitorPage}
          ru={ru}
        />
        {selected && (
          <form
            className="form admin-confirm"
            onSubmit={(event) => {
              event.preventDefault()
              action.mutate({ id: selected.id, paused: !selected.paused, password })
            }}
          >
            <h3>
              {selected.name} —{' '}
              {selected.paused ? (ru ? 'возобновление' : 'resume') : ru ? 'пауза' : 'pause'}
            </h3>
            <label>
              {ru ? 'Подтверди своим паролем' : 'Confirm with your password'}
              <input
                type="password"
                required
                maxLength={128}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            {action.error instanceof ApiError && action.error.code === 'invalid_password' ? (
              <p role="alert">{ru ? 'Неверный пароль' : 'Incorrect password'}</p>
            ) : (
              action.error && <ErrorBox error={action.error} />
            )}
            <div>
              <button className="button primary" disabled={action.isPending || !password}>
                {ru ? 'Подтвердить' : 'Confirm'}
              </button>{' '}
              <button
                className="button"
                type="button"
                disabled={action.isPending}
                onClick={() => {
                  setSelected(null)
                  setPassword('')
                }}
              >
                {ru ? 'Отмена' : 'Cancel'}
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="panel settings-section">
        <h2>{ru ? 'Последние действия владельца' : 'Recent owner actions'}</h2>
        {!audit.data?.length && <p>{ru ? 'Действий пока нет.' : 'No actions yet.'}</p>}
        {audit.data?.map((item) => (
          <p key={item.id}>
            {new Date(item.created_at).toLocaleString(locale)} ·{' '}
            {item.action === 'pause_monitor'
              ? ru
                ? 'Пауза'
                : 'Pause'
              : ru
                ? 'Возобновление'
                : 'Resume'}{' '}
            · <code>{item.target_id}</code>
          </p>
        ))}
      </section>
    </>
  )
}

function Pager({
  page,
  total,
  change,
  ru,
}: {
  page: number
  total: number
  change: (value: number) => void
  ru: boolean
}) {
  return (
    <div className="admin-pager">
      <button className="button" disabled={page <= 1} onClick={() => change(page - 1)}>
        {ru ? 'Назад' : 'Previous'}
      </button>
      <span>
        {page} / {Math.max(1, Math.ceil(total / 30))}
      </span>
      <button className="button" disabled={page * 30 >= total} onClick={() => change(page + 1)}>
        {ru ? 'Далее' : 'Next'}
      </button>
    </div>
  )
}
