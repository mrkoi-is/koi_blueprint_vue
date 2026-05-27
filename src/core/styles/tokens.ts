import { theme } from 'ant-design-vue'
import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context'
import type { ColorMode } from '../store'

/**
 * Single source of truth for `<a-config-provider :theme="..." />`.
 *
 * Per AGENTS.md: do NOT override `.ant-*` classes ad-hoc. Adjust tokens here
 * instead so the change applies consistently across the design surface.
 */
export function buildThemeConfig(mode: ColorMode): ThemeConfig {
  return {
    algorithm: mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: '#1677ff',
      colorInfo: '#1677ff',
      colorSuccess: '#52c41a',
      colorWarning: '#faad14',
      colorError: '#ff4d4f',
      borderRadius: 6,
      fontSize: 14,
      wireframe: false
    }
  }
}
