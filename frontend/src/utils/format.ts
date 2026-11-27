export function number(value: number | null | undefined, suffix = '', digits = 0): string {
  return value == null || !Number.isFinite(value)
    ? '—'
    : `${value.toLocaleString(undefined, { maximumFractionDigits: digits })}${suffix}`
}
export function date(value: string | null | undefined, locale = 'en'): string {
  if (!value || Number.isNaN(Date.parse(value))) return '—'
  return new Date(value).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
export function duration(seconds: number, locale = 'en'): string {
  const minutes = Math.floor(seconds / 60)
  const [h, m, s] = locale === 'ru' ? ['ч', 'мин', 'с'] : ['h', 'm', 's']
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}${h} ${minutes % 60}${m}`
    : minutes > 0
      ? `${minutes}${m} ${seconds % 60}${s}`
      : `${seconds}${s}`
}
