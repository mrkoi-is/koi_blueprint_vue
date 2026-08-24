import { nextTick, createApp, defineComponent, h } from 'vue'
import { App as AntApp } from 'ant-design-vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ApiNotifierBridge from '@/shared/components/ApiNotifierBridge.vue'
import { apiNotifier } from '@/core/api/notifier'

const { messageError } = vi.hoisted(() => ({ messageError: vi.fn() }))

vi.mock('@/shared/composables/useMessage', () => ({
  useMessage: () => ({
    message: {
      error: messageError,
      warning: vi.fn(),
      info: vi.fn(),
      success: vi.fn()
    }
  })
}))

describe('API notifier bridge', () => {
  let app: ReturnType<typeof createApp> | undefined
  let host: HTMLDivElement | undefined

  afterEach(() => {
    app?.unmount()
    host?.remove()
    messageError.mockReset()
    app = undefined
    host = undefined
  })

  it('forwards API errors to the mounted Ant Design message handler', async () => {
    const Root = defineComponent({
      setup() {
        return () =>
          h(AntApp, null, {
            default: () => h(ApiNotifierBridge)
          })
      }
    })

    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp(Root)
    app.mount(host)
    await nextTick()

    apiNotifier.error('request failed')

    expect(messageError).toHaveBeenCalledOnce()
    expect(messageError).toHaveBeenCalledWith('request failed')
  })
})
