import dayjs from 'dayjs'

/** Format an ISO date / timestamp into a localized display string. */
export function formatDate(value: string | number | Date | null | undefined, fmt = 'YYYY-MM-DD HH:mm'): string {
  if (value === null || value === undefined || value === '') return '-'
  const m = dayjs(value)
  return m.isValid() ? m.format(fmt) : '-'
}

/** Format a number with thousands separators. */
export function formatNumber(value: number | null | undefined, fractionDigits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '-'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  })
}
