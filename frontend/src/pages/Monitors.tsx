import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { api } from '../services/api'
import { useI18n } from '../i18n'
import type { Monitor, Page } from '../types'
import { MonitorTable } from '../components/MonitorTable'
import { Empty, ErrorBox, Pagination, Skeleton } from '../components/ui'
import { MonitorForm } from '../features/MonitorForm'
export function Monitors() {
  const { t } = useI18n(),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [add, setAdd] = useState(false)
  const query = useQuery({
    queryKey: ['monitors', search, status, page],
    queryFn: () =>
      api<Page<Monitor>>(
        `/monitors?search=${encodeURIComponent(search)}&status=${status}&page=${page}`,
      ),
    refetchInterval: 10000,
  })
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{t('monitors')}</h1>
          <p>{t('monitorsText')}</p>
        </div>
        <button className="button primary" onClick={() => setAdd(true)}>
          <Plus size={17} />
          {t('addMonitor')}
        </button>
      </header>
      <section className="panel">
        <div className="filter-bar">
          <div className="search">
            <Search size={17} />
            <input
              aria-label={t('searchMonitors')}
              placeholder={t('searchMonitors')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <select
            aria-label={t('status')}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('allStatuses')}</option>
            {(['UP', 'DOWN', 'PAUSED', 'PENDING'] as const).map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </div>
        {query.isPending ? (
          <Skeleton />
        ) : query.error ? (
          <ErrorBox error={query.error} retry={() => void query.refetch()} />
        ) : query.data?.items.length ? (
          <>
            <MonitorTable items={query.data.items} />
            <Pagination page={page} total={query.data.total} size={30} onPage={setPage} />
          </>
        ) : (
          <Empty
            title={t(search || status ? 'noResults' : 'noMonitors')}
            text={t(search || status ? 'noResultsHint' : 'noMonitorsHint')}
            icon="pulse"
          >
            {!search && !status && (
              <button className="button primary" onClick={() => setAdd(true)}>
                {t('addMonitor')}
              </button>
            )}
          </Empty>
        )}
      </section>
      {add && <MonitorForm onClose={() => setAdd(false)} />}
    </>
  )
}
