import dayjs from 'dayjs'

/**
 * 将 ISO 日期字符串/时间戳格式化为本地显示文本。
 *
 * @param value 日期时间值
 * @param fmt 目标格式化模板（默认 `'YYYY-MM-DD HH:mm'`）
 */
export function formatDate(
  value: string | number | Date | null | undefined,
  fmt = 'YYYY-MM-DD HH:mm'
): string {
  if (value === null || value === undefined || value === '') return '-'
  const m = dayjs(value)
  return m.isValid() ? m.format(fmt) : '-'
}

/**
 * 将数值格式化为带千分位分隔符的显示文本。
 *
 * @param value 数值
 * @param fractionDigits 保留的小数位数（默认为 0）
 */
export function formatNumber(value: number | null | undefined, fractionDigits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '-'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  })
}
