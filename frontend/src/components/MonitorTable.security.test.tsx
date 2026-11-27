import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, cleanup } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import type { Monitor } from '../types'
import { MonitorTable } from './MonitorTable'

afterEach(cleanup)
test('renders a stored HTML payload as plain text, never as executable markup', () => {
  const payload = '<img src=x onerror="window.pulseXss=true">'
  const monitor: Monitor = {
    id: 'security-test',
    name: payload,
    url: 'https://example.com',
    status: 'PENDING',
    paused: false,
    interval_seconds: 60,
    timeout_seconds: 10,
    expected_status: 200,
    notify: true,
    next_check_at: null,
    last_check: null,
    history: [],
    checks: 0,
    uptime: null,
    response_ms: null,
  }
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter>
        <MonitorTable items={[monitor]} />
      </BrowserRouter>
    </QueryClientProvider>,
  )
  expect(screen.getByText(payload)).toBeTruthy()
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('[onerror]')).toBeNull()
})
