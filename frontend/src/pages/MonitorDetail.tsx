import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Globe2 } from 'lucide-react'
import { api } from '../services/api'
import type { Check, Monitor, Page } from '../types'
import { useI18n } from '../i18n'
import { date, number } from '../utils/format'
import { Empty, ErrorBox, Pagination, Skeleton, StatusBadge } from '../components/ui'
import { Chart, Period } from '../components/Charts'
import { MonitorActions } from '../features/MonitorActions'
import { IncidentList } from './Incidents'
import { useReason } from '../hooks/useReason'

export function MonitorDetail() {
  const reason = useReason()
  const { id } = useParams(),
    { t, locale } = useI18n(),
    [days, setDays] = useState(1),
    [success, setSuccess] = useState(''),
    [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['monitor', id, days],
    queryFn: () => api<Monitor>(`/monitors/${id}?days=${days}`),
    refetchInterval: 10000,
  })
  const checks = useQuery({
    queryKey: ['checks', id, days, success, page],
    queryFn: () =>
      api<Page<Check>>(
        `/monitors/${id}/checks?days=${days}&page=${page}${success ? '&success=' + success : ''}`,
      ),
    refetchInterval: 10000,
  })
  if (query.isPending) return <Skeleton />
  if (query.error) return <ErrorBox error={query.error} retry={() => void query.refetch()} />
  const monitor = query.data!
  return (
    <>
      <Link className="back-link" to="/app/monitors">
        {t('back')}
      </Link>
      <header className="page-heading detail-heading">
        <div>
          <h1>
            <Globe2 size={25} />
            {monitor.name}
            <StatusBadge status={monitor.status} />
          </h1>
          <p className="mono">{monitor.url}</p>
        </div>
        <MonitorActions monitor={monitor} expanded />
      </header>
      <div className="detail-stats">
        {(
          [
            { key: 'uptime', value: number(monitor.uptime, '%', 2) },
            { key: 'avgResponse', value: number(monitor.response_ms, ' ms') },
            { key: 'httpStatus', value: number(monitor.last_check?.status_code) },
            { key: 'interval', value: `${monitor.interval_seconds / 60} ${t('minute')}` },
            { key: 'lastCheck', value: date(monitor.last_check?.checked_at, locale) },
            { key: 'nextCheck', value: date(monitor.next_check_at, locale) },
          ] as const
        ).map(({ key, value }) => (
          <div key={key}>
            <small>{t(key)}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="panel-heading">
          <h2>{t('responseTime')}</h2>
          <Period
            value={days}
            onChange={(value) => {
              setDays(value)
              setPage(1)
            }}
          />
        </div>
        <Chart data={monitor.series ?? []} />
      </section>
      <p className="footnote">{t('uptimeMethod')}</p>
      <section className="panel">
        <div className="panel-heading">
          <h2>{t('checkHistory')}</h2>
          <select
            aria-label={t('result')}
            value={success}
            onChange={(e) => {
              setSuccess(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('all')}</option>
            <option value="true">{t('successful')}</option>
            <option value="false">{t('failed')}</option>
          </select>
        </div>
        {checks.isPending ? (
          <Skeleton />
        ) : checks.error ? (
          <ErrorBox error={checks.error} retry={() => void checks.refetch()} />
        ) : !checks.data?.items.length ? (
          <Empty title={t('noChecks')} />
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t('lastCheck')}</th>
                    <th>{t('result')}</th>
                    <th>{t('httpStatus')}</th>
                    <th>{t('responseTime')}</th>
                    <th>{t('reason')}</th>
                  </tr>
                </thead>
                <tbody>
                  {checks.data.items.map((check) => (
                    <tr key={check.id}>
                      <td>{date(check.checked_at, locale)}</td>
                      <td>
                        <StatusBadge status={check.success ? 'UP' : 'DOWN'} />
                      </td>
                      <td className="mono">{number(check.status_code)}</td>
                      <td className="mono">{number(check.response_ms, ' ms')}</td>
                      <td className="subtle">{reason(check.error)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={checks.data.total} size={50} onPage={setPage} />
          </>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>{t('incidents')}</h2>
          <Link to={`/app/incidents?monitor=${id}`} className="text-link">
            {t('viewAll')}
          </Link>
        </div>
        <IncidentList items={monitor.incidents ?? []} />
      </section>
    </>
  )
}
