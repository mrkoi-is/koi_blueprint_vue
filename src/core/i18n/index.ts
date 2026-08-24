/**
 * 国际化实例工厂。
 * 使用 Composition API 模式（legacy: false）。
 */
import { createI18n } from 'vue-i18n'
import type { LocaleCode } from '@/core/store/app'
import zhCN from './locales/zh-CN'
import enUS from './locales/en-US'

const messages = {
  'zh-CN': zhCN,
  'en-US': enUS
} as const

export type MessageSchema = typeof zhCN

/**
 * 创建应用 vue-i18n 国际化实例。
 *
 * @param locale 默认初始语言代码（`'zh-CN'` 或 `'en-US'`）
 */
export function createAppI18n(locale: LocaleCode) {
  return createI18n<[MessageSchema], LocaleCode>({
    locale,
    fallbackLocale: 'en-US',
    messages
  })
}
