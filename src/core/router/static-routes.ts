/**
 * 静态路由配置。
 *
 * 当 `VITE_ROUTE_MODE=static` 时使用，无需后端 API 返回菜单数据。
 * 结构与后端 MenuItemRaw 一致，由 generateDynamicRoutes() 转换为路由。
 */
import type { MenuItemRaw } from './types'

export const staticMenus: MenuItemRaw[] = [
  {
    path: 'dashboard',
    name: 'dashboard',
    title: 'Dashboard',
    icon: 'DashboardOutlined',
    component: 'dashboard/views/DashboardView',
    order: 1
  },
  {
    path: 'system',
    name: 'system',
    title: 'System',
    icon: 'SettingOutlined',
    redirect: '/system/user',
    order: 100,
    children: [
      {
        path: 'user',
        name: 'system-user',
        title: 'User Management',
        icon: 'TeamOutlined',
        component: 'system/views/UserListView',
        order: 1
      },
      {
        path: 'role',
        name: 'system-role',
        title: 'Role Management',
        icon: 'SafetyCertificateOutlined',
        component: 'system/views/RoleListView',
        roles: ['SUPER_ADMIN'],
        order: 2
      }
    ]
  }
]
