import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nProvider, useI18n } from '../i18n'
import { ThemeProvider, useTheme } from '../hooks/useTheme'
import { StatusBadge } from './ui'
afterEach(() => {
  cleanup()
  localStorage.clear()
})
function Preferences() {
  const { t, locale, setLocale } = useI18n()
  const { theme, toggle } = useTheme()
  return (
    <>
      <button onClick={() => setLocale(locale === 'en' ? 'ru' : 'en')}>language</button>
      <button onClick={toggle}>theme</button>
      <span>{t('overview')}</span>
      <span>{theme}</span>
      <StatusBadge status="PAUSED" />
    </>
  )
}
test('switches language and theme and persists both preferences', async () => {
  render(
    <I18nProvider>
      <ThemeProvider>
        <Preferences />
      </ThemeProvider>
    </I18nProvider>,
  )
  expect(screen.getByText('Overview')).toBeTruthy()
  expect(screen.getByText('Paused')).toBeTruthy()
  await userEvent.click(screen.getByText('language'))
  expect(screen.getByText('Обзор')).toBeTruthy()
  expect(screen.getByText('Приостановлен')).toBeTruthy()
  expect(localStorage.getItem('pulse-language')).toBe('ru')
  await userEvent.click(screen.getByText('theme'))
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(localStorage.getItem('pulse-theme')).toBe('light')
})
