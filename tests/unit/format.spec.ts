import { describe, expect, it } from 'vitest'
import { formatDate, formatNumber } from '@/shared/utils'

describe('formatDate', () => {
  it('returns a dash for nullish inputs', () => {
    expect(formatDate(null)).toBe('-')
    expect(formatDate(undefined)).toBe('-')
    expect(formatDate('')).toBe('-')
  })

  it('formats a parseable ISO string', () => {
    expect(formatDate('2025-01-02T03:04:05Z', 'YYYY-MM-DD')).toBe('2025-01-02')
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
