import { App as AntApp } from 'ant-design-vue'

/**
 * 获取具备 Ant Design Vue 主题上下文的 message / notification / modal 实例 Hook。
 *
 * 重要约束（遵循项目规范）：根组件 `App.vue` 必须包裹在 `<a-app>` 容器内。
 * 若脱离 `<a-app>` 上下文调用，将降级为静态 API 并丢失主题配置。
 * 请务必在组件树上下文内部使用此组合式函数。
 */
export function useMessage() {
  return AntApp.useApp()
}
