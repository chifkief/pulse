import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import { api, json } from '../services/api'
import { useI18n, type Key } from '../i18n'
import type { Notice, Page } from '../types'
import { date } from '../utils/format'
import { Empty, ErrorBox, Pagination, Skeleton } from '../components/ui'
export function Notifications() {
  const { t, locale } = useI18n(),
    client = useQueryClient(),
    [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['notifications', page],
    queryFn: () => api<Page<Notice> & { unread: number }>(`/notifications?page=${page}`),
    refetchInterval: 10000,
  })
  const mutation = useMutation({
    mutationFn: (id: string) =>
      api(`/notifications/${id === 'all' ? 'read-all' : id + '/read'}`, json('POST')),
    onSuccess: () => {
      void client.invalidateQueries()
    },
  })
  const deliveryKeys = ['sent', 'pending', 'disabled', 'unknown', 'sending', 'failed']
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{t('notifications')}</h1>
          <p>{t('notificationsText')}</p>
        </div>
        <button
          className="button"
          onClick={() => mutation.mutate('all')}
          disabled={mutation.isPending || !query.data?.unread}
        >
          <CheckCheck size={17} />
          {t('markAllRead')}
        </button>
      </header>
      {mutation.error && <ErrorBox error={mutation.error} />}
      <section className="panel">
        {query.isPending ? (
          <Skeleton />
        ) : query.error ? (
          <ErrorBox error={query.error} retry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <Empty title={t('noNotifications')} text={t('noNotificationsHint')} />
        ) : (
          <>
            <div className="notification-list">
              {query.data.items.map((item) => (
                <article key={item.id} className={`notification ${!item.read ? 'unread' : ''}`}>
                  <span className={`notice-icon ${item.kind}`}>
                    <Bell size={18} />
                  </span>
                  <div>
                    <h3>
                      {t(item.kind === 'down' ? 'downNotice' : item.kind)}{' '}
                      <span className="muted">·</span>{' '}
                      {item.monitor_id ? (
                        <Link to={`/app/monitors/${item.monitor_id}`}>{item.monitor_name}</Link>
                      ) : (
                        item.monitor_name
                      )}
                    </h3>
                    <p>{date(item.created_at, locale)}</p>
                    <small>
                      {t('delivery')}:{' '}
                      {t((deliveryKeys.includes(item.delivery) ? item.delivery : 'unknown') as Key)}
                    </small>
                  </div>
                  {!item.read && (
                    <button
                      className="button small"
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate(item.id)}
                    >
                      {t('markRead')}
                    </button>
                  )}
                </article>
              ))}
            </div>
            <Pagination page={page} total={query.data.total} size={30} onPage={setPage} />
          </>
        )}
      </section>
    </>
  )
}
