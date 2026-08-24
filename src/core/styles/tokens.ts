import { theme } from 'ant-design-vue'
import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context'
import type { ColorMode } from '../store'

/**
 * `<a-config-provider :theme="..." />` 主题配置的单一事实来源。
 *
 * 遵循项目规范：禁止随意手写添加 `.ant-*` 类名覆盖样式。
 * 需调整设计规范时，应在此处统一定义主题 Token，确保全局 UI 风格的一致性。
 *
 * @param mode 当前主题明暗模式（`'light'` 或 `'dark'`）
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
