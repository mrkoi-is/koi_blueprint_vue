import { http } from '@/core/api'
import type { MenuItemRaw } from '@/core/router/types'

export interface LoginRequest {
  username: string
  password: string
}

export interface LoginResponse {
  token: string
  refreshToken?: string
  user: AuthenticatedUser
}

export interface AuthenticatedUser {
  id: string
  username: string
  displayName?: string
  roles: string[]
}

export const authApi = {
  login(payload: LoginRequest): Promise<LoginResponse> {
    return http.post<LoginResponse, LoginRequest>('/v1/auth/login', payload, { skipAuth: true })
  },

  me(): Promise<AuthenticatedUser> {
    return http.get<AuthenticatedUser>('/v1/auth/me')
  },

  logout(): Promise<void> {
    return http.post<void>('/v1/auth/logout')
  },

  /** 获取当前用户的菜单权限数据。 */
  fetchMenus(): Promise<MenuItemRaw[]> {
    return http.get<MenuItemRaw[]>('/v1/auth/menus')
  }
}
