/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Human-readable application title shown in the document <title> and shells. */
  readonly VITE_APP_TITLE: string
  /** Base URL used by the centralized Axios client. */
  readonly VITE_API_BASE_URL: string
  /** Enables the built-in Vite mock middleware while serving locally. */
  readonly VITE_USE_MOCK: 'true' | 'false'
  /** Selects frontend-owned static routes or backend-driven dynamic menus. */
  readonly VITE_ROUTE_MODE: 'static' | 'dynamic'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>
  export default component
}
