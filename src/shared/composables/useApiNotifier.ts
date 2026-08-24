import { onMounted, onUnmounted } from 'vue'
import { apiNotifier, type NotifyLevel } from '@/core/api/notifier'
import { useMessage } from './useMessage'

/**
 * 在 App.vue 中调用，将 HTTP 拦截器的通知桥接到 theme-aware 的 `useMessage()`。
 *
 * 工作原理：
 * 1. `apiNotifier`（core/api 层）发布通知事件
 * 2. 本 composable 订阅事件并通过 `useMessage()` 显示
 * 3. 因为 `useMessage()` 基于 `<a-app>` 上下文，通知会跟随主题配色
 *
 * `ApiNotifierBridge.vue` mounts this composable beneath Ant Design Vue's
 * `<a-app>` provider, so notifications always resolve the correct context.
 */
export function useApiNotifier(): void {
  const { message } = useMessage()

  const handler = (level: NotifyLevel, content: string): void => {
    message[level](content)
  }

  onMounted(() => {
    apiNotifier.mount(handler)
  })

  onUnmounted(() => {
    apiNotifier.unmount()
  })
}
