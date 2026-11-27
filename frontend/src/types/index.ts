export type User = { id: string; name: string; email: string; is_admin?: boolean }
export type Status = 'UP' | 'DOWN' | 'PAUSED' | 'PENDING'
export type Check = {
  id: string
  checked_at: string
  success: boolean
  status_code: number | null
  response_ms: number
  error_category: string | null
  error: string | null
}
export type Point = {
  time: string
  total: number
  successful: number
  failed: number
  uptime: number
  response_ms: number
}
export type Incident = {
  id: string
  monitor_id: string
  monitor_name: string
  started_at: string
  resolved_at: string | null
  duration_seconds: number
  reason: string
}
export type MonitorInput = {
  name: string
  url: string
  interval_seconds: number
  timeout_seconds: number
  expected_status: number
  notify: boolean
}
export type Monitor = MonitorInput & {
  id: string
  status: Status
  paused: boolean
  next_check_at: string | null
  last_check: Check | null
  history: Check[]
  checks: number
  uptime: number | null
  response_ms: number | null
  series?: Point[]
  incidents?: Incident[]
}
export type Dashboard = {
  total: number
  up: number
  down: number
  paused: number
  pending: number
  checks: number
  uptime: number | null
  response_ms: number | null
  series: Point[]
}
export type Page<T> = { items: T[]; total: number; page: number; page_size: number }
export type Notice = {
  id: string
  kind: 'created' | 'down' | 'recovered' | 'configuration'
  monitor_name: string
  monitor_id: string | null
  created_at: string
  read: boolean
  delivery: string
  duration_seconds: number | null
}
export type Preferences = {
  down: boolean
  recovered: boolean
  created: boolean
  configuration: boolean
}
