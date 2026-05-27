import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    /** Document title fragment; the router updates `document.title` from it. */
    title?: string
    /** Whether the route requires an authenticated session. Defaults to `true`. */
    requiresAuth?: boolean
    /** Optional role gate. The auth store must include at least one of these. */
    roles?: readonly string[]
    /** Skip the main `<BasicLayout>` shell (e.g. for login, error pages). */
    layout?: 'basic' | 'blank'
    /** Icon name string for the sidebar menu (e.g. "DashboardOutlined"). */
    icon?: string
    /** If true, the route is accessible but hidden from the sidebar menu. */
    hidden?: boolean
    /** Sort order for menu rendering. Lower values appear first. */
    order?: number
  }
}

/**
 * 后端返回的菜单数据结构。
 * 由 `generateDynamicRoutes()` 转换为 `RouteRecordRaw[]`。
 */
export interface MenuItemRaw {
  /** 路由路径（相对于父级，如 "dashboard" 或 "system/role"） */
  path: string
  /** 路由名称（唯一标识） */
  name: string
  /** 菜单标题 */
  title: string
  /** 图标名称（对应 @ant-design/icons-vue 组件名） */
  icon?: string
  /** 视图组件路径（相对于 modules/，如 "dashboard/views/DashboardView"） */
  component?: string
  /** 重定向路径 */
  redirect?: string
  /** 允许访问的角色列表 */
  roles?: string[]
  /** 子菜单 */
  children?: MenuItemRaw[]
  /** 隐藏菜单但可访问 */
  hidden?: boolean
  /** 排序权重（小的在前） */
  order?: number
}
