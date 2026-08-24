import { createPinia, type Pinia } from 'pinia'

/** 创建并初始化应用 Pinia 状态管理实例。 */
export function createAppPinia(): Pinia {
  return createPinia()
}

export { useAppStore } from './app'
export type { ColorMode, LocaleCode } from './app'
export { useTabStore } from './tabs'
export type { TabItem } from './tabs'
