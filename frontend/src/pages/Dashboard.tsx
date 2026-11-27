import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  CheckCircle2,
  Clock3,
  Plus,
  Server,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { api } from '../services/api'
import type { Dashboard as Data, Monitor, Page } from '../types'
import { number } from '../utils/format'
import { Empty, ErrorBox, Skeleton } from '../components/ui'
import { Chart, Period } from '../components/Charts'
import { MonitorTable } from '../components/MonitorTable'
import { MonitorForm } from '../features/MonitorForm'

export function Dashboard() {
  const { t } = useI18n(),
    [days, setDays] = useState(1),
    [add, setAdd] = useState(false)
  const summary = useQuery({
    queryKey: ['dashboard', days],
    queryFn: () => api<Data>(`/dashboard?days=${days}`),
    refetchInterval: 10000,
  })
  const monitors = useQuery({
    queryKey: ['monitors', 'overview'],
    queryFn: () => api<Page<Monitor>>('/monitors'),
    refetchInterval: 10000,
  })
  const data = summary.data
  return (
    <>
      <header className="page-heading">
        <div>
          <span className="section-label">PULSE / {t('workspace')}</span>
          <h1>{t('overview')}</h1>
          <p>{t('overviewText')}</p>
        </div>
        <button className="button primary" onClick={() => setAdd(true)}>
          <Plus size={17} />
          {t('addMonitor')}
        </button>
      </header>
      {summary.isPending ? (
        <Skeleton />
      ) : summary.error ? (
        <ErrorBox error={summary.error} retry={() => void summary.refetch()} />
      ) : (
        data && (
          <>
            <div className={`health-banner ${data.down ? 'warning' : ''}`}>
              <span className="health-icon">
                {data.down ? <TriangleAlert size={18} /> : <CheckCircle2 size={18} />}
              </span>
              <span>
                {t(
                  data.down
                    ? 'attention'
                    : !data.checks
                      ? 'awaiting'
                      : data.paused
                        ? 'pausedSummary'
                        : 'allOperational',
                )}
              </span>
              <small>
                {number(data.checks)} {t('checkCount').toLowerCase()}
              </small>
            </div>
            <div className="stats-grid">
              {(
                [
                  { label: 'totalMonitors', value: number(data.total), icon: Server },
                  { label: 'operational', value: number(data.up), icon: CheckCircle2 },
                  { label: 'down', value: number(data.down), icon: TriangleAlert },
                  { label: 'uptime', value: number(data.uptime, '%', 2), icon: ShieldCheck },
                  { label: 'avgResponse', value: number(data.response_ms, ' ms'), icon: Clock3 },
                ] as const
              ).map(({ label, value, icon: Icon }) => (
                <div className="stat" key={label}>
                  <div>
                    <span>{t(label)}</span>
                    <Icon size={16} />
                  </div>
                  <strong
                    className={
                      label === 'operational' ? 'green' : label === 'down' && data.down ? 'red' : ''
                    }
                  >
                    {value}
                  </strong>
                </div>
              ))}
            </div>
            <section className="panel response-panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    <Activity size={17} />
                    {t('responseTime')}
                  </h2>
                  <p>{t('responseCaption')}</p>
                </div>
                <Period value={days} onChange={setDays} />
              </div>
              <Chart data={data.series} />
            </section>
            <div className="chart-grid">
              <section className="panel">
                <div className="panel-heading">
                  <h2>{t('availability')}</h2>
                  <span className="subtle">%</span>
                </div>
                <Chart data={data.series} kind="uptime" compact />
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <h2>{t('checkHistory')}</h2>
                  <div className="legend">
                    <span>{t('successful')}</span>
                    <span>{t('failed')}</span>
                  </div>
                </div>
                <Chart data={data.series} kind="checks" compact />
              </section>
            </div>
          </>
        )
      )}
      <section className="panel">
        <div className="panel-heading">
          <h2>
            {t('yourMonitors')}{' '}
            {monitors.data && <span className="count">{monitors.data.total}</span>}
          </h2>
          <Link className="text-link" to="/app/monitors">
            {t('viewAll')}
          </Link>
        </div>
        {monitors.isPending ? (
          <Skeleton />
        ) : monitors.error ? (
          <ErrorBox error={monitors.error} retry={() => void monitors.refetch()} />
        ) : monitors.data?.items.length ? (
          <MonitorTable items={monitors.data.items} />
        ) : (
          <Empty title={t('noMonitors')} text={t('noMonitorsHint')} icon="pulse">
            <button className="button primary" onClick={() => setAdd(true)}>
              <Plus size={16} />
              {t('addMonitor')}
            </button>
          </Empty>
        )}
      </section>
      <p className="footnote">{t('uptimeMethod')}</p>
      {add && <MonitorForm onClose={() => setAdd(false)} />}
    </>
  )
}
