# 可选的 `axios-auth-refresh` 集成方案

本脚手架**不默认依赖** `axios-auth-refresh`。其默认客户端使用可注入的 `setAuthRefreshHandler()` 契约，同时注册完整会话失效处理器，通过 session epoch 隔离旧响应，自动合并并发刷新请求，并将失败请求限制为最多重放一次。

仅当传统 JWT 项目明确希望使用第三方包管理 401 队列时，才建议采用此变体。示例代码基于 `axios-auth-refresh` 5.0.2（其 Axios peer 依赖范围为 `>=1.0.0`）。在升级依赖包或使用新配置项之前，请查阅 [官方上游文档](https://github.com/Flyrell/axios-auth-refresh/tree/v5.0.2)。

## 集成边界与原则

这是一种**替换客户端模式（Replacement-client pattern）**，而不是简单地向现有 `apiClient` 叠加一个拦截器：

- 默认的 `apiClient` 已经内置了 401 处理机制。若强行附加第二个刷新拦截器，会导致刷新、重放、页面重定向和会话清理行为产生冲突与竞争。
- 需构建一个替代的独立 Axios 实例，将集中式响应/错误解包策略及安全读取重试策略迁移至该实例，并将 Orval Mutator 指向该新实例。
- 当由该第三方库全权负责 Token 刷新时，不要再调用 `setAuthRefreshHandler()`。
- 替代客户端必须重新实现旧会话响应隔离、完整 Pinia/路由/Tabs 失效，以及明确登出后禁止 Cookie 自动恢复的 logout intent 语义；第三方库不会自动提供这些业务会话边界。
- 发送 Token 刷新请求时必须使用另一个独立的纯净 Axios 实例，防止刷新请求自身被拦截器拦截。
- Access Token 依然仅保存在内存中，并严格遵守后端的 Cookie 与 CSRF 校验契约。

## 安装依赖

```bash
npm install axios-auth-refresh@^5.0.2
```

该操作会修改 `package.json` 与 `package-lock.json`；默认脚手架中不包含此依赖。

## 拦截器示例

以下代码片段仅安装 Token 注入与刷新逻辑。请将其集成至替代客户端中，并同步保留本脚手架的请求超时、信封规范化、全局错误通知以及 `axios-retry` 安全读取重试规则。

```ts
import axios, { type AxiosInstance } from 'axios'
import { createAuthRefresh, type AxiosAuthRefreshRequestConfig } from 'axios-auth-refresh'

interface RefreshResult {
  accessToken: string
}

const refreshClient = axios.create({
  baseURL: '/api/v1',
  withCredentials: true
})

export function installJwtRefresh(
  client: AxiosInstance,
  getAccessToken: () => string | null,
  setAccessToken: (token: string | null) => void,
  getCsrfToken: () => string | null
): number {
  client.interceptors.request.use((config) => {
    const token = getAccessToken()
    if (token) config.headers.set('Authorization', `Bearer ${token}`)
    return config
  })

  return createAuthRefresh(
    client,
    async () => {
      const csrfToken = getCsrfToken()
      const response = await refreshClient.post<RefreshResult>('/auth/refresh', undefined, {
        headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : undefined,
        skipAuthRefresh: true
      } as AxiosAuthRefreshRequestConfig)

      setAccessToken(response.data.accessToken)
    },
    {
      statusCodes: [401],
      deduplicateRefresh: true,
      maxRetries: 1
    }
  )
}
```

请求拦截器在执行时动态读取 Token，确保排队等待及被重放的请求均使用刷新后的最新 Token。若后端接口返回标准 `{ code, message, data, requestId }` 响应结构，需相应地调整刷新响应的类型定义，并提取 `response.data.data.accessToken`。

## 必需的安全防护措施

- 保持 `deduplicateRefresh: true`，确保并发失败的请求共享单次刷新调用。
- 保持 `maxRetries: 1`，以符合脚手架“失败请求最多重放一次”的边界约束。
- 保持 `statusCodes: [401]`；不要将其他任意权限或业务错误转变为刷新触发器。
- 严禁启用 `interceptNetworkError`，除非经过验证的 CORS 限制确有需要，且刷新回调能够明确区分离线/网络故障与真实的认证失败。
- 严格遵循 `axios-retry` 的限制：仅允许 GET/HEAD/OPTIONS 请求、最多重试两次、不重试 `401`、刷新 operation 必须显式禁用重试、不重试已取消请求或业务写操作；禁止通过 URL 字符串猜测例外。
- 若刷新请求可能经过受拦截的实例，必须显式标记 `skipAuthRefresh: true`。
- 当 Token 刷新最终失败时，清空内存中的认证状态并导航跳转至登录页面。
- 清理范围必须覆盖用户、Token、菜单、动态路由和 Tabs；排队或延迟返回的旧会话 401 不得清理当前新会话。
- 推荐使用 HttpOnly、`Secure` 且配置了合理 `SameSite` 策略的 Refresh Cookie。针对每次基于 Cookie 认证的写操作（包括后端契约有要求的刷新接口），均需发送 CSRF 凭证。

## 验收检查项

在启用替代客户端之前，请补充测试用例以证明：

- 并发的 401 响应仅触发一次 Token 刷新请求；
- 处于挂起等待状态的请求使用更新后的 Access Token 恢复执行；
- 原始失败请求最多被重放一次；
- 刷新失败时能正常清理会话，不出现拦截器无限死循环；
- 刷新请求与业务写操作绝不会被 `axios-retry` 拦截重试；
- CSRF 凭证和会话 Cookie 能够正确到达刷新接口；
- Orval 生成的 API 请求均正常使用该替换客户端实例。

关于默认设计与完整仓库验证矩阵，请参阅 [`api-client.md`](api-client.md)。
