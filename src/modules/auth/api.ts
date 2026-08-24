import { unwrapData } from '@/core/api/generated-helpers'
import { getAuth } from '@/core/api/generated/auth/auth'
import type {
  AuthenticatedUser,
  LoginRequest,
  LoginResponse,
  MenuItem,
  RefreshResponse
} from '@/core/api/generated/client.schemas'

const generatedAuthApi = getAuth()

/** 认证业务模块 API 轻量适配器。 */
export const authApi = {
  /** 用户登录。 */
  login(payload: LoginRequest): Promise<LoginResponse> {
    return generatedAuthApi.authLogin(payload).then(unwrapData)
  },

  /** 刷新 Token 会话。 */
  refresh(): Promise<RefreshResponse> {
    return generatedAuthApi.authRefresh().then(unwrapData)
  },

  /** 获取当前登录用户信息。 */
  me(): Promise<AuthenticatedUser> {
    return generatedAuthApi.authMe().then(unwrapData)
  },

  /** 用户登出并注销服务端会话。 */
  async logout(): Promise<void> {
    await generatedAuthApi.authLogout()
  },

  /** 获取当前登录用户的权限菜单树。 */
  fetchMenus(): Promise<MenuItem[]> {
    return generatedAuthApi.authMenus().then(unwrapData)
  }
}

export type { AuthenticatedUser, LoginRequest, LoginResponse, MenuItem, RefreshResponse }
