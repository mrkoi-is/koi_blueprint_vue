import { createApp } from 'vue'
import { observeRoutes, observations } from '@/core/observations'
import App from './App.vue'
import { createAppPinia } from '@/core/store'
import { createAppRouter } from '@/core/router'
import { createAppI18n } from '@/core/i18n'
import { vPermission } from '@/shared/directives/permission'
import { useAppStore } from '@/core/store/app'
import '@/core/styles'

async function bootstrap(): Promise<void> {
  const app = createApp(App)

  app.use(createAppPinia())
  const router = createAppRouter()
  const startup = observations.begin('startup.mount')
  app.onUnmount(observeRoutes(router))
  app.use(router)

  // 注意：必须在此之前初始化 Pinia，以便从 AppStore 读取持久化的语言配置。
  const appStore = useAppStore()
  app.use(createAppI18n(appStore.locale))

  app.directive('permission', vPermission)

  app.config.errorHandler = (err, _vm, info) => {
    // 此处可上报至业务的可观测性平台（如 Sentry 等）。
    // 保留控制台输出以便在本地开发时快速定位排查。
    console.error('[app:error]', info, err)
  }

  app.mount('#app')
  startup.finish()
}

void bootstrap()
