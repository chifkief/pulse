import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useI18n } from '../i18n'
import type { Check, Point } from '../types'
import { Empty } from './ui'

export function Period({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useI18n()
  return (
    <div className="segmented">
      {([1, 7, 30] as const).map((day, index) => (
        <button key={day} className={value === day ? 'active' : ''} onClick={() => onChange(day)}>
          {t((['last24', 'last7', 'last30'] as const)[index])}
        </button>
      ))}
    </div>
  )
}
export function HistoryBars({ checks }: { checks: Check[] }) {
  const { t, locale } = useI18n()
  return (
    <div className="history-bars" aria-label={t('recentChecks')}>
      {checks.length
        ? checks.map((check) => (
            <span
              key={check.id}
              className={check.success ? 'ok' : 'fail'}
              title={`${new Date(check.checked_at).toLocaleString(locale)} · ${check.response_ms} ms · ${check.status_code ?? '—'}`}
            />
          ))
        : Array.from({ length: 32 }, (_, i) => <span key={i} />)}
    </div>
  )
}
export function Chart({
  data,
  kind = 'response',
  compact = false,
}: {
  data: Point[]
  kind?: 'response' | 'uptime' | 'checks'
  compact?: boolean
}) {
  const { t, locale } = useI18n()
  if (!data.length)
    return (
      <div className="chart-empty">
        <Empty title={t('noData')} text={compact ? undefined : t('noDataHint')} icon="pulse" />
      </div>
    )
  const axis = { stroke: 'var(--muted)', fontSize: 12, tickLine: false, axisLine: false }
  const tick = (value: string) =>
    new Date(value).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit' })
  const common = (
    <>
      <CartesianGrid stroke="var(--border)" strokeDasharray="3 5" vertical={false} />
      <XAxis {...axis} dataKey="time" tickFormatter={tick} minTickGap={70} />
      <YAxis {...axis} width={46} domain={kind === 'uptime' ? [0, 100] : ['auto', 'auto']} />
      <Tooltip
        contentStyle={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          color: 'var(--text)',
        }}
        labelFormatter={(value) => tick(String(value))}
      />
    </>
  )
  return (
    <div className={`chart ${compact ? 'compact' : ''}`}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === 'checks' ? (
          <BarChart data={data}>
            {common}
            <Bar
              dataKey="successful"
              name={t('successful')}
              stackId="checks"
              fill="#22c55e"
              isAnimationActive={false}
              maxBarSize={32}
            />
            <Bar
              dataKey="failed"
              name={t('failed')}
              stackId="checks"
              fill="#ef4444"
              isAnimationActive={false}
              maxBarSize={32}
            />
          </BarChart>
        ) : (
          <AreaChart data={data}>
            {common}
            <defs>
              <linearGradient id={`fill-${kind}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22c55e" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#22c55e" stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey={kind === 'uptime' ? 'uptime' : 'response_ms'}
              name={kind === 'uptime' ? t('uptime') + ' %' : t('responseTime') + ' ms'}
              stroke="#22c55e"
              strokeWidth={2}
              fill={`url(#fill-${kind})`}
              isAnimationActive={false}
              dot={data.length === 1 ? { r: 4 } : false}
            />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
