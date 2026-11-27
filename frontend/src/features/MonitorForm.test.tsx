import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nProvider } from '../i18n'
import { MonitorForm } from './MonitorForm'
afterEach(() => {
  cleanup()
  localStorage.clear()
})
test('rejects an empty monitor form before making a network request', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <MonitorForm onClose={() => {}} />
      </I18nProvider>
    </QueryClientProvider>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Create monitor' }))
  expect(await screen.findByText('This field is required.')).toBeTruthy()
  expect(screen.getByText('Enter a valid HTTP or HTTPS URL.')).toBeTruthy()
  expect(fetchSpy).not.toHaveBeenCalled()
  fetchSpy.mockRestore()
})
