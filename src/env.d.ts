// 环境变量类型定义
/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 集中式 Axios 客户端使用的基础请求路径。 */
  readonly VITE_API_BASE_URL: string
  /** 路由模式：`'static'` 纯前端静态路由，`'dynamic'` 后端权限菜单动态路由。 */
  readonly VITE_ROUTE_MODE: 'static' | 'dynamic'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
