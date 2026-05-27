import { defineStore } from 'pinia'
import { ref } from 'vue'
import { storage } from '@/shared/utils'

export type ColorMode = 'light' | 'dark'
export type LocaleCode = 'zh-CN' | 'en-US'

const PREFERENCES_KEY = 'preferences'

interface PersistedState {
  colorMode: ColorMode
  locale: LocaleCode
  siderCollapsed: boolean
}

/**
 * Global UI/app-shell preferences. Domain stores live inside their own
 * `src/modules/{domain}/store.ts` files — this store only owns
 * cross-cutting application state.
 */
export const useAppStore = defineStore('core/app', () => {
  const persisted = (storage.get<PersistedState>(PREFERENCES_KEY) ?? {}) as Partial<PersistedState>
  const colorMode = ref<ColorMode>(persisted.colorMode ?? 'light')
  const locale = ref<LocaleCode>(persisted.locale ?? 'zh-CN')
  const siderCollapsed = ref<boolean>(persisted.siderCollapsed ?? false)

  function persist(): void {
    storage.set(PREFERENCES_KEY, {
      colorMode: colorMode.value,
      locale: locale.value,
      siderCollapsed: siderCollapsed.value
    })
  }

  function setColorMode(next: ColorMode): void {
    colorMode.value = next
    persist()
  }

  function toggleColorMode(): void {
    setColorMode(colorMode.value === 'dark' ? 'light' : 'dark')
  }

  function setLocale(next: LocaleCode): void {
    locale.value = next
    persist()
  }

  function toggleSider(): void {
    siderCollapsed.value = !siderCollapsed.value
    persist()
  }

  return {
    colorMode,
    locale,
    siderCollapsed,
    setColorMode,
    toggleColorMode,
    setLocale,
    toggleSider
  }
})
