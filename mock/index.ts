import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import type {
  ApiResponse,
  AuthenticatedUser,
  LoginRequest,
  MenuItem
} from '../src/core/api/generated/client.schemas.ts'

type MockEnvelope<T> = ApiResponse & { data: T }

const ADMIN_PROFILE: AuthenticatedUser = {
  id: 'usr_001',
  username: 'admin',
  displayName: 'Administrator',
  roles: ['SUPER_ADMIN']
}

const ADMIN_MENUS: MenuItem[] = [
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

interface MockSession {
  accessToken: string
  refreshToken: string
  csrfToken: string
}

const sessionsByAccessToken = new Map<string, MockSession>()
const sessionsByRefreshToken = new Map<string, MockSession>()
let sessionSequence = 0

function createSession(): MockSession {
  sessionSequence += 1
  const session: MockSession = {
    accessToken: `mock-jwt-token-${sessionSequence}`,
    refreshToken: `mock-refresh-session-${sessionSequence}`,
    csrfToken: `mock-csrf-token-${sessionSequence}`
  }
  sessionsByAccessToken.set(session.accessToken, session)
  sessionsByRefreshToken.set(session.refreshToken, session)
  return session
}

function revokeSession(session: MockSession): void {
  sessionsByAccessToken.delete(session.accessToken)
  sessionsByRefreshToken.delete(session.refreshToken)
}

function ok<T>(data: T): MockEnvelope<T> {
  return {
    code: 'OK',
    message: 'Success',
    data,
    requestId: `mock-${Date.now()}`
  }
}

function fail(code: string, message: string): MockEnvelope<null> {
  return {
    code,
    message,
    data: null,
    requestId: `mock-${Date.now()}`
  }
}

function expiresAt(): string {
  return new Date(Date.now() + 10 * 60 * 1000).toISOString()
}

function parseCookies(request: IncomingMessage): Record<string, string> {
  return Object.fromEntries(
    (request.headers.cookie ?? '')
      .split(';')
      .map((cookie) => cookie.trim())
      .filter(Boolean)
      .map((cookie) => {
        const separator = cookie.indexOf('=')
        const key = separator < 0 ? cookie : cookie.slice(0, separator)
        const value = separator < 0 ? '' : cookie.slice(separator + 1)
        return [key, decodeURIComponent(value)]
      })
  )
}

async function readJson<T>(request: IncomingMessage): Promise<T | null> {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  if (chunks.length === 0) return null
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T
}

function writeJson<T>(
  response: ServerResponse,
  status: number,
  envelope: MockEnvelope<T>,
  cookies: string[] = []
): void {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (cookies.length > 0) response.setHeader('Set-Cookie', cookies)
  response.end(JSON.stringify(envelope))
}

function sessionCookies(session: MockSession): string[] {
  return [
    `koi_refresh=${encodeURIComponent(session.refreshToken)}; HttpOnly; Path=/api/v1/auth; SameSite=Strict`,
    `koi_csrf=${encodeURIComponent(session.csrfToken)}; Path=/; SameSite=Strict`
  ]
}

function clearedSessionCookies(): string[] {
  return [
    'koi_refresh=; HttpOnly; Max-Age=0; Path=/api/v1/auth; SameSite=Strict',
    'koi_csrf=; Max-Age=0; Path=/; SameSite=Strict'
  ]
}

function accessSession(request: IncomingMessage): MockSession | undefined {
  const authorization = request.headers.authorization
  if (!authorization?.startsWith('Bearer ')) return undefined
  return sessionsByAccessToken.get(authorization.slice('Bearer '.length))
}

function refreshSession(request: IncomingMessage): MockSession | undefined {
  const cookies = parseCookies(request)
  const csrfHeader = request.headers['x-csrf-token']
  const session = sessionsByRefreshToken.get(cookies.koi_refresh ?? '')
  if (!session) return undefined
  return cookies.koi_csrf === session.csrfToken && csrfHeader === session.csrfToken
    ? session
    : undefined
}

function hasValidCsrfProof(request: IncomingMessage, session: MockSession): boolean {
  const cookies = parseCookies(request)
  return (
    cookies.koi_csrf === session.csrfToken && request.headers['x-csrf-token'] === session.csrfToken
  )
}

async function handleAuthRequest(
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const method = request.method ?? 'GET'
  const path = new URL(request.url ?? '/', 'http://localhost').pathname

  if (method === 'POST' && path === '/api/v1/auth/login') {
    const body = await readJson<Partial<LoginRequest>>(request)
    if (body?.username !== 'admin' || body.password !== 'admin') {
      writeJson(response, 401, fail('AUTH_INVALID_CREDENTIALS', 'Invalid username or password.'))
      return
    }
    const session = createSession()
    writeJson(
      response,
      200,
      ok({ accessToken: session.accessToken, expiresAt: expiresAt(), user: ADMIN_PROFILE }),
      sessionCookies(session)
    )
    return
  }

  if (method === 'POST' && path === '/api/v1/auth/refresh') {
    const previousSession = refreshSession(request)
    if (!previousSession) {
      writeJson(response, 401, fail('AUTH_INVALID_TOKEN', 'Invalid refresh session.'))
      return
    }
    revokeSession(previousSession)
    const session = createSession()
    writeJson(
      response,
      200,
      ok({ accessToken: session.accessToken, expiresAt: expiresAt(), user: ADMIN_PROFILE }),
      sessionCookies(session)
    )
    return
  }

  if (method === 'POST' && path === '/api/v1/auth/logout') {
    const bearerSession = accessSession(request)
    const browserSession = refreshSession(request)
    const session = browserSession ?? bearerSession
    if (!session || (!browserSession && !hasValidCsrfProof(request, session))) {
      writeJson(response, 401, fail('UNAUTHENTICATED', 'Authentication and CSRF proof required.'))
      return
    }
    if (bearerSession && bearerSession !== session) revokeSession(bearerSession)
    revokeSession(session)
    writeJson(response, 200, ok(true), clearedSessionCookies())
    return
  }

  if (!accessSession(request)) {
    writeJson(response, 401, fail('UNAUTHENTICATED', 'Authentication required.'))
    return
  }

  if (method === 'GET' && path === '/api/v1/auth/me') {
    writeJson(response, 200, ok(ADMIN_PROFILE))
    return
  }

  if (method === 'GET' && path === '/api/v1/auth/menus') {
    writeJson(response, 200, ok(ADMIN_MENUS))
    return
  }

  writeJson(response, 404, fail('NOT_FOUND', 'Mock route not found.'))
}

function mockApiMiddleware(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void
): void {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname
  if (!path.startsWith('/api/v1/auth/')) {
    next()
    return
  }
  void handleAuthRequest(request, response).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown mock server error'
    writeJson(response, 500, fail('MOCK_SERVER_ERROR', message))
  })
}

/**
 * 创建内置 Vite 本地开发 Mock 中间件插件。
 *
 * @param enabled 是否启用 Mock 中间件
 */
export function createMockApiPlugin(enabled: boolean): Plugin {
  return {
    name: 'koi-mock-api',
    apply: 'serve',
    configureServer(server) {
      if (!enabled) return
      server.middlewares.use(mockApiMiddleware)
    },
    configurePreviewServer(server) {
      if (!enabled) return
      server.middlewares.use(mockApiMiddleware)
    }
  }
}
