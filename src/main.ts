import { createApp } from 'vue'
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
  app.use(createAppRouter())
  
  // Note: App store must be initialized before this point to get the locale
  const appStore = useAppStore()
  app.use(createAppI18n(appStore.locale))

  app.directive('permission', vPermission)

  app.config.errorHandler = (err, _vm, info) => {
    // Forward to your observability tool (Sentry, etc.) here.
    // Keep a console fallback so dev errors stay visible.
    console.error('[app:error]', info, err)
  }

  app.mount('#app')
}

void bootstrap()
