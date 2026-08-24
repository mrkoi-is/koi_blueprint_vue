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
 * 全局 UI 与应用外壳偏好设置 Store。
 * 业务领域状态应置于各自的 `src/modules/{domain}/store.ts` 中，
 * 本 Store 仅负责管理跨模块的通用应用状态（主题明暗、语言、侧边栏折叠等）。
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
