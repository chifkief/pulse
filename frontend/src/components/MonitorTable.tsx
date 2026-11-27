import { Link } from 'react-router-dom'
import { Globe2 } from 'lucide-react'
import type { Monitor } from '../types'
import { useI18n } from '../i18n'
import { date, number } from '../utils/format'
import { StatusBadge } from './ui'
import { HistoryBars } from './Charts'
import { MonitorActions } from '../features/MonitorActions'
export function MonitorTable({ items }: { items: Monitor[] }) {
  const { t, locale } = useI18n()
  return (
    <div className="table-scroll">
      <table className="monitor-table">
        <thead>
          <tr>
            <th>{t('monitor')}</th>
            <th>{t('status')}</th>
            <th>{t('uptime')}</th>
            <th>{t('responseTime')}</th>
            <th>{t('recentChecks')}</th>
            <th>{t('lastCheck')}</th>
            <th>
              <span className="sr-only">{t('actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((monitor) => (
            <tr key={monitor.id}>
              <td>
                <Link to={`/app/monitors/${monitor.id}`} className="monitor-link">
                  <span className="monitor-icon">
                    <Globe2 size={17} />
                  </span>
                  <div>
                    <strong>{monitor.name}</strong>
                    <small className="mono">{monitor.url}</small>
                  </div>
                </Link>
              </td>
              <td>
                <StatusBadge status={monitor.status} />
              </td>
              <td className="mono">{number(monitor.uptime, '%', 2)}</td>
              <td className="mono">{number(monitor.last_check?.response_ms, ' ms')}</td>
              <td>
                <HistoryBars checks={monitor.history} />
              </td>
              <td className="subtle nowrap">{date(monitor.last_check?.checked_at, locale)}</td>
              <td>
                <MonitorActions monitor={monitor} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
