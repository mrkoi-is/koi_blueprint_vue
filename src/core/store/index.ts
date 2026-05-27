import { createPinia, type Pinia } from 'pinia'

export function createAppPinia(): Pinia {
  return createPinia()
}

export { useAppStore } from './app'
export type { ColorMode, LocaleCode } from './app'
export { useTabStore } from './tabs'
export type { TabItem } from './tabs'
