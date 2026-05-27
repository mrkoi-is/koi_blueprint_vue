import type { MockMethod } from 'vite-plugin-mock'

interface ApiResponse<T> {
  code: string
  message: string
  data: T
  requestId: string
}

function ok<T>(data: T, requestId = `mock-${Date.now()}`): ApiResponse<T> {
  return { code: 'OK', message: 'Success', data, requestId }
}

function fail(code: string, message: string, requestId = `mock-${Date.now()}`): ApiResponse<null> {
  return { code, message, data: null, requestId }
}

const ADMIN_PROFILE = {
  id: 'usr_001',
  username: 'admin',
  displayName: 'Administrator',
  roles: ['SUPER_ADMIN']
}

/**
 * 动态菜单数据 — 模拟后端返回的菜单结构。
 *
 * component 字段为相对于 `src/modules/` 的路径（不含 .vue 后缀），
 * 由前端 `import.meta.glob` 自动解析。
 */
const ADMIN_MENUS = [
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

export default [
  {
    url: '/api/v1/auth/login',
    method: 'post',
    response: ({ body }: { body?: { username?: string; password?: string } }) => {
      const { username, password } = body ?? {}
      if (username === 'admin' && password === 'admin') {
        return ok({ 
          token: 'mock-jwt-token', 
          refreshToken: 'mock-refresh-token',
          user: ADMIN_PROFILE 
        })
      }
      return fail('AUTH_INVALID_CREDENTIALS', 'Invalid username or password.')
    }
  },
  {
    url: '/api/v1/auth/me',
    method: 'get',
    response: () => ok(ADMIN_PROFILE)
  },
  {
    url: '/api/v1/auth/logout',
    method: 'post',
    response: () => ok<null>(null)
  },
  {
    url: '/api/v1/auth/menus',
    method: 'get',
    response: () => ok(ADMIN_MENUS)
  },
  {
    url: '/api/v1/auth/refresh',
    method: 'post',
    response: ({ body }: { body?: { refreshToken?: string } }) => {
      const { refreshToken } = body ?? {}
      if (refreshToken === 'mock-refresh-token') {
        return ok({
          token: 'mock-jwt-token-refreshed',
          refreshToken: 'mock-refresh-token-new'
        })
      }
      return fail('AUTH_INVALID_TOKEN', 'Invalid refresh token.')
    }
  }
] as MockMethod[]
