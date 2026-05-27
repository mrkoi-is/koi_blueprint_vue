/**
 * 轻量级 API 通知通道。
 *
 * HTTP 拦截器运行在 Vue 组件树之外，无法直接使用 `useMessage()` composable。
 * 此模块提供一个发布/订阅桥接：HTTP 层通过 `apiNotifier` 发布通知事件，
 * Vue 组件层（App.vue）通过 `useApiNotifier()` 订阅并用 theme-aware 的
 * `useMessage()` 显示。
 *
 * 这是 vue-vben-admin / vue-pure-admin 等行业标杆项目的通用模式。
 */

export type NotifyLevel = 'error' | 'warning' | 'info' | 'success'

export type NotifyHandler = (level: NotifyLevel, content: string) => void

class ApiNotifier {
  private handler: NotifyHandler | null = null

  /**
   * 挂载通知处理器（由 `useApiNotifier` composable 在 App.vue 中调用）。
   * 同一时刻仅支持一个处理器（单 App 实例）。
   */
  mount(handler: NotifyHandler): void {
    this.handler = handler
  }

  /** 卸载通知处理器。 */
  unmount(): void {
    this.handler = null
  }

  /** 发布错误通知。 */
  error(content: string): void {
    this.handler?.('error', content)
  }

  /** 发布警告通知。 */
  warning(content: string): void {
    this.handler?.('warning', content)
  }

  /** 发布信息通知。 */
  info(content: string): void {
    this.handler?.('info', content)
  }

  /** 发布成功通知。 */
  success(content: string): void {
    this.handler?.('success', content)
  }
}

/** 全局单例 — HTTP 拦截器通过此实例发布通知。 */
export const apiNotifier = new ApiNotifier()
