// Env var types
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string
  readonly VITE_ROUTE_MODE: 'static' | 'dynamic'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
