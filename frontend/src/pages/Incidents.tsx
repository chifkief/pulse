import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, CircleAlert } from 'lucide-react'
import { api } from '../services/api'
import { useI18n } from '../i18n'
import type { Incident, Page } from '../types'
import { date, duration } from '../utils/format'
import { Empty, ErrorBox, Pagination, Skeleton } from '../components/ui'
import { useReason } from '../hooks/useReason'

export function IncidentList({ items }: { items: Incident[] }) {
  const reason = useReason()
  const { t, locale } = useI18n()
  if (!items.length) return <Empty title={t('noIncidents')} text={t('noIncidentsHint')} />
  return (
    <div className="incident-list">
      {items.map((item) => (
        <details className="incident" key={item.id}>
          <summary>
            <span className={`incident-icon ${item.resolved_at ? 'resolved' : 'open'}`}>
              {item.resolved_at ? <CheckCircle2 size={19} /> : <CircleAlert size={19} />}
            </span>
            <div>
              <strong>{item.monitor_name}</strong>
              <small>{date(item.started_at, locale)}</small>
            </div>
            <span className={`badge ${item.resolved_at ? 'up' : 'down'}`}>
              {t(item.resolved_at ? 'resolved' : 'open')}
            </span>
            <span className="mono incident-duration">
              {duration(item.duration_seconds, locale)}
            </span>
          </summary>
          <div className="incident-body">
            <p>
              <strong>{t('reason')}: </strong>
              {reason(item.reason)}
            </p>
            <h4>{t('events')}</h4>
            <div className="event">
              <span className="event-dot red-bg" />
              {t('incidentOpened')}
              <time>{date(item.started_at, locale)}</time>
            </div>
            <div className="event">
              <span className={`event-dot ${item.resolved_at ? 'green-bg' : ''}`} />
              {t(item.resolved_at ? 'incidentRecovered' : 'ongoing')}
              <time>{date(item.resolved_at, locale)}</time>
            </div>
            <Link className="text-link" to={`/app/monitors/${item.monitor_id}`}>
              {t('details')}
            </Link>
          </div>
        </details>
      ))}
    </div>
  )
}
export function Incidents() {
  const { t } = useI18n(),
    [status, setStatus] = useState('all'),
    [page, setPage] = useState(1),
    [params] = useSearchParams()
  const query = useQuery({
    queryKey: ['incidents', status, page, params.get('monitor')],
    queryFn: () =>
      api<Page<Incident>>(
        `/incidents?status=${status}&page=${page}${params.get('monitor') ? '&monitor_id=' + encodeURIComponent(params.get('monitor')!) : ''}`,
      ),
    refetchInterval: 10000,
  })
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{t('incidents')}</h1>
          <p>{t('incidentsText')}</p>
        </div>
      </header>
      <section className="panel">
        <div className="panel-heading">
          <div className="segmented">
            {(['all', 'open', 'resolved'] as const).map((value) => (
              <button
                key={value}
                className={status === value ? 'active' : ''}
                onClick={() => {
                  setStatus(value)
                  setPage(1)
                }}
              >
                {t(value)}
              </button>
            ))}
          </div>
        </div>
        {query.isPending ? (
          <Skeleton />
        ) : query.error ? (
          <ErrorBox error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <IncidentList items={query.data?.items ?? []} />
            <Pagination page={page} total={query.data?.total ?? 0} size={30} onPage={setPage} />
          </>
        )}
      </section>
    </>
  )
}
