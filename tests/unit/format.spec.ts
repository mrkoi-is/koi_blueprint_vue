import { describe, expect, it } from 'vitest'
import { formatDate, formatNumber } from '@/shared/utils'

describe('formatDate', () => {
  it('returns a dash for nullish inputs', () => {
    expect(formatDate(null)).toBe('-')
    expect(formatDate(undefined)).toBe('-')
    expect(formatDate('')).toBe('-')
  })

  it('formats an ISO instant using its local calendar date', () => {
    const local = new Date(2025, 0, 2, 3, 4, 5)
    expect(formatDate(local.toISOString(), 'YYYY-MM-DD HH:mm')).toBe('2025-01-02 03:04')
    const instant = '2025-01-02T03:04:05Z'
    const date = new Date(instant)
    const pad = (n: number) => String(n).padStart(2, '0')
    const expected = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
    expect(formatDate(instant, 'YYYY-MM-DD')).toBe(expected)
  })

  it('returns a dash for unparseable input', () => {
    expect(formatDate('not-a-date')).toBe('-')
  })
})

describe('formatNumber', () => {
  it('returns a dash for nullish and NaN', () => {
    expect(formatNumber(null)).toBe('-')
    expect(formatNumber(undefined)).toBe('-')
    expect(formatNumber(Number.NaN)).toBe('-')
  })

  it('formats with thousands separators', () => {
    expect(formatNumber(1234567)).toMatch(/1[.,]234[.,]567/)
  })
})
