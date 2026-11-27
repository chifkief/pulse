import { useI18n, type Key } from '../i18n'

const reasons: Record<string, Key> = {
  'Request exceeded its time limit': 'reasonTimeout',
  'Public hostname could not be resolved': 'reasonDns',
  'TLS verification failed': 'reasonTls',
  'Connection failed': 'reasonConnection',
  'HTTP transport failed': 'reasonConnection',
  http_https_only: 'publicUrl',
  url_credentials_or_fragment: 'reasonUrl',
  port_not_allowed: 'publicUrl',
  invalid_url: 'invalidUrl',
  public_host_required: 'publicUrl',
  public_ip_required: 'publicUrl',
  dns_non_public_address: 'reasonPrivateDns',
  redirect_limit: 'reasonRedirect',
  response_too_large: 'reasonLarge',
}
export function useReason() {
  const { t } = useI18n()
  return (message: string | null) => {
    if (!message) return '—'
    const status = /^Expected (\d+); received (\d+)$/.exec(message)
    if (status) return `${t('expectedStatus')}: ${status[1]}; ${t('receivedStatus')}: ${status[2]}`
    return t(reasons[message] ?? 'reasonUnavailable')
  }
}
