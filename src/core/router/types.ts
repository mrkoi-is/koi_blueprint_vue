import 'vue-router'
import type { MenuItem } from '@/core/api/generated/client.schemas'

declare module 'vue-router' {
  interface RouteMeta {
    /** 文档页面标题片段；路由切换时会自动同步至 `document.title`。 */
    title?: string
    /** 是否需要登录认证才能访问。默认为 `true`。 */
    requiresAuth?: boolean
    /** 是否跳过权限菜单初始化；仅用于授权初始化失败后的可重试错误页。 */
    skipAuthorizationBootstrap?: boolean
    /** 可选的角色权限限制列表。当前用户必须拥有其中至少一个角色。 */
    roles?: readonly string[]
    /** 布局外壳类型（`'basic'` 为主外壳，`'blank'` 为空白布局，如登录页或错误页）。 */
    layout?: 'basic' | 'blank'
    /** 侧边栏菜单图标名称（例如 `"DashboardOutlined"`）。 */
    icon?: string
    /** 是否在侧边栏菜单中隐藏。为 `true` 时路由依然可访问但不显示在菜单中。 */
    hidden?: boolean
    /** 菜单排序权重。数值越小排序越靠前。 */
    order?: number
  }
}

/** 供动态路由系统消费的 OpenAPI 生成菜单契约类型。 */
export type MenuItemRaw = MenuItem
