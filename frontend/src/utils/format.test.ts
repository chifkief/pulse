import { date, duration, number } from './format'
describe('safe display formatting', () => {
  it('does not invent uptime or display NaN for missing data', () => {
    expect(number(null, '%')).toBe('—')
    expect(number(NaN)).toBe('—')
    expect(number(0, '%')).toBe('0%')
  })
  it('rejects invalid timestamps', () => {
    expect(date('bad date')).toBe('—')
    expect(date(null)).toBe('—')
    expect(date('2026-11-26T12:00:00Z')).not.toBe('—')
  })
  it('localizes duration units', () => {
    expect(duration(62)).toBe('1m 2s')
    expect(duration(3662, 'ru')).toBe('1ч 1мин')
  })
})
