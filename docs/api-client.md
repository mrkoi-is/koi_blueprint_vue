# API 客户端架构

本文档是生成的 API 客户端代码、Axios 统一边界、重试策略与 Token 刷新机制的唯一事实来源。

## 请求调用链路

```text
contracts/openapi.yaml
        │ npm run api:generate
        ▼
src/core/api/generated/       Orval 生成的客户端与传输层 DTO
        │ operationId 对应的显式 Mutator
        ▼
src/core/api/mutator.ts       受保护/公开认证/登出请求策略
        │ apiClient
        ▼
src/core/api/client.ts        认证、CSRF、重试、响应解包与全局错误通知策略
        │ login / refresh / logout 共享 Cookie 独占事务
        ▼
src/core/api/auth-cookie-transaction.ts  Web Locks 严格互斥与不支持时安全失败
        │
        ▼
后端服务 / 内置 Mock 中间件
```

各业务模块在生成的传输层代码与自身 Store/视图之间放置一层轻量适配器。例如，`src/modules/auth/api.ts` 获取生成的 Auth 客户端，解包契约中的 `data` 属性，并按需重新导出生成的 DTO 类型。视图组件与 Store 不得直接导入 Axios。

## Orval 配置规范

`orval.config.ts` 明确配置了以下规则：

| 配置项                               | 配置值                   | 说明与原因                                                |
| ------------------------------------ | ------------------------ | --------------------------------------------------------- |
| `input.target`                       | `contracts/openapi.yaml` | 单一可编辑的契约源。                                      |
| `output.client`                      | `axios`                  | 命令式类型化客户端，避免引入不必要的 Query Cache 库依赖。 |
| `output.mode`                        | `tags-split`             | 按照 OpenAPI 标签（Tag）拆分为独立的客户端目录。          |
| `output.clean`                       | `true`                   | 自动清理重命名或已删除操作留下的陈旧生成代码。            |
| `output.override.mutator`            | `generatedRequest`       | 将每个生成的请求统一路由至集中式 Axios 策略处理器。       |
| `output.override.operations`         | 认证操作级 Mutator       | 为登录、刷新与登出显式选择安全策略，避免运行时猜测 URL。  |
| `output.override.useNamedParameters` | `true`                   | 生成稳定、显式的命名参数调用签名。                        |

`src/core/api/generated/` 目录完全归 Orval 管理。请勿在该目录下放置手写代码：`clean: true` 配置会在重新生成时将其删除。项目在 `api:generate` 脚本中统一执行代码格式化，请勿重新添加旧版 Orval 示例中的 `output.prettier` 选项。

默认不安装 `@tanstack/vue-query`。仅在产品有明确的服务端状态缓存需求，并制定了统一的缓存失效、错误处理与 Loading 规范时，才考虑引入。

## 契约与代码生成工作流

1. 在 `contracts/openapi.yaml` 中新增或修改接口、`operationId`、Tag、请求结构与响应结构。
2. 执行 `npm run api:generate`。
3. 检查生成的代码文件。例如某标签会生成 `src/core/api/generated/auth/auth.ts`，共享 Schema 位于 `src/core/api/generated/client.schemas.ts`。
4. 更新业务领域的 `api.ts` 适配器，消费生成的 DTO，并清理重复的手写 DTO。
5. 补充或更新相关测试，并将契约文件与生成的代码一并提交。

`npm run api:verify` 会重新生成客户端，要求 `contracts/openapi.yaml`、`orval.config.ts`、`package.json`、`package-lock.json`、`.prettierrc.json` 与 `.prettierignore` 均处于 Git 追踪状态且不存在未暂存修改，比对生成产物与 Git 索引，并在存在未追踪文件或内容漂移时中断。该门禁用于 CI 干净构建以及本地提交前的快速检查。契约、受影响的生成输入与生成文件必须一并暂存；若检查失败，请排查差异而非绕过检查。`npm run package:verify` 同样以 Git 索引为候选边界，拒绝 npm 清单中的未追踪文件；本地验证前应先暂存完整提交候选，或在隔离的全追踪副本中运行。

## 自定义 Mutator

OpenAPI 契约中的操作路径根植于 `/auth/...`，环境变量 `VITE_API_BASE_URL` 默认统一为 `/api/v1`。Axios 将二者组合为 `/api/v1/auth/login` 等实际路径；Mutator 不再拼接版本前缀。部署环境若使用其他网关前缀，只需调整 Base URL。

Orval 按 `operationId` 显式选择 `generatedRequest`、`publicAuthGeneratedRequest` 或 `logoutGeneratedRequest`。新增公开认证操作时必须在 `orval.config.ts` 中声明对应覆盖，不能依赖 URL 字符串推断：

| 操作名称   | `skipAuth` | `skipAuthRefresh` | `skipRetry` | `useLogoutCredentials` | `silent` | 原因说明                                                        |
| ---------- | ---------- | ----------------- | ----------- | ---------------------- | -------- | --------------------------------------------------------------- |
| 登录       | 是         | 是                | 是          | 否                     | 是       | 尚未持有 Bearer Token；表单层独占上下文错误提示，避免双 Toast。 |
| 刷新       | 是         | 是                | 是          | 否                     | 是       | 使用 Cookie/CSRF 凭证；静默处理且禁止产生刷新或重试递归。       |
| 登出       | 否         | 是                | 是          | 是                     | 否       | 显式消费一次性撤销凭据；严禁对写操作执行自动重试。              |
| 受保护请求 | 否         | 否                | 否          | 否                     | 否       | 携带 Bearer Token，并在发生 401 时进入标准的无感刷新重放流程。  |

生成的响应保留了 OpenAPI 原始信封结构，以保证生成的返回类型精确。客户端响应拦截器在返回前统一校验信封：非 `OK` 的业务状态码（即使 HTTP 状态码为 2xx）或畸形信封都会被转换为 `ApiError` 并抛出；Mutator 侧的同类检查仅作为防御性兜底。当业务层仅需载荷内容时，由模块适配器调用 `unwrapData` 进行解包。

## 集中式请求配置标志（RequestExtras）

基础设施代码可通过自定义 Mutator 或通用客户端传递以下 `RequestExtras` 配置：

| 标志                   | 作用说明                                                 |
| ---------------------- | -------------------------------------------------------- |
| `skipAuth`             | 不在请求头中附带内存中的 Bearer Token。                  |
| `skipAuthRefresh`      | 请求遇到 401 时不触发默认的 Token 刷新处理流程。         |
| `silent`               | 发生异常时不弹出全局错误消息通知。                       |
| `skipRetry`            | 显式禁止 `axios-retry`；认证 Cookie 操作必须启用。       |
| `useLogoutCredentials` | 仅登出 operation 使用；消费一次性 Bearer/CSRF 撤销快照。 |
| `rawResponse`          | 保留完整响应报文（包含外层信封），不进行集中解包。       |
| `authRetry`            | 内部保护标志，用于标记 Token 刷新成功后的单次请求重放。  |
| `authSessionEpoch`     | 内部会话版本；用于拒绝旧会话延迟返回的 401。             |
| `apiOriginRequest`     | 内部来源标志；跨来源绝对 URL 不参与主 API 认证生命周期。 |

禁止在视图组件或 Store 中随意散落这些标志配置。所有特例操作应统一在 Mutator 或经过文档记录的基础设施适配器中声明。

## 身份认证模型

默认浏览器会话遵循以下安全边界：

- **Access Token**：仅保存在模块内存中，通过 `Authorization: Bearer ...` 请求头传递。
- **Refresh Token**：通过 HttpOnly Cookie 存储。在生产环境中必须同时配置 `Secure` 与适当的 `SameSite` 策略。
- **CSRF 防护**：针对 POST、PUT、PATCH 和 DELETE 写操作，自动从可读的 `koi_csrf` Cookie 读取并复制到 `X-CSRF-Token` 请求头中。OpenAPI 对刷新与注销同时声明 `csrfCookie` 和 `csrfHeader`，服务端必须验证两者相等且属于当前会话。
- **凭证传递**：配置 `withCredentials: true`，以便在同源/CORS 允许的情况下携带会话 Cookie。
- **来源隔离**：客户端在 `createApiClient()` 时解析并冻结可信 API origin。请求级 `baseURL` 只能改变实际目标，不能重定义信任；绝对 URL 只有与该固定 origin 同源时才会收到 Authorization、CSRF 或 Cookie。跨来源响应不会触发主 API 的刷新、会话失效、登录跳转或全局错误通知。
- **响应信封**：成功与错误响应都必须包含字符串 `requestId`；缺失时客户端按畸形响应安全失败。

Auth Store 通过 `setAuthRefreshHandler()` 同时注册刷新与完整会话失效逻辑。当受保护请求返回 401 时：

1. `axios-retry` 拒绝重试 401 响应。
2. 响应拦截器触发注入的 Refresh Handler。
3. 多个并发失败的请求共享同一个刷新 Promise。
4. 每个受保护请求记录发出时的 session epoch；响应到达及等待刷新结束后都会重新校验，旧会话 401 直接拒绝，不刷新、不清理、不跳转且不产生旧错误通知。
5. 刷新成功后，所有等待的失败请求附带 `authRetry: true` 和新 Token 重放一次。
6. 若刷新失败（或第二次返回 401），注入的失效 Handler 会清空 Pinia 用户、内存 Token、菜单、动态路由与 Tabs，再跳转登录页。

HTTP 客户端不直接依赖 Auth Store。这种单向依赖倒置保证了客户端可独立测试，并允许接入方按需替换刷新机制。

登录、刷新与登出都会修改同一浏览器 Cookie jar。`runAuthCookieTransaction()` 以同源 Web Locks 命名锁为三类请求建立严格跨标签独占区。Web Locks 是本脚手架明确的浏览器支持基线，生产部署必须使用 HTTPS 安全上下文；API 不可用时，登录与刷新在认证 HTTP 请求发出前安全失败，登出仍立即完成本地失效但不会发送无锁远程请求。项目不使用 localStorage/Cookie 单键租约模拟互斥，因为它们缺少原子 compare-and-set，无法约束已经发出的 `Set-Cookie` 响应。由此可保证支持环境中旧注销/刷新响应先完成，新登录才会发出；session epoch 仅负责 JavaScript 状态隔离，不能替代该浏览器事务边界。

同一 Auth Store 的登录采用请求前单飞：已有登录未完成时，后续调用直接返回 `false`，不会再发出可能覆盖 Cookie 的 HTTP 请求。显式登录成功时，Store 使用 `replaceAuthSession()` 原子接纳新会话：递增 session epoch、丢弃旧登出快照和 logout-pending 状态、替换内存 Access Token，同时保留登录响应刚写入的 Refresh/CSRF Cookie。该路径不得复用 `clearAuthState()`；后者属于失效/登出语义，会删除可读 CSRF Cookie。失败的登录请求不会预先销毁当前有效会话；若尝试已被登出意图淘汰，其延迟错误也不会再显示为当前登录失败。

认证提交、登录后导航与授权菜单初始化是三个边界。登录只提交新认证会话并清除旧菜单/路由缓存，随后由路由守卫加载静态或动态菜单；导航异常使用独立提示，不得归类为凭据错误。菜单服务失败不会被误报为用户名或密码错误，也不会回滚已经成功的认证；守卫会进入 `/503` 授权初始化错误页，保留会话并允许用户从错误页重新触发菜单加载。冷会话恢复同样由守卫强制刷新授权菜单，避免长期复用旧权限。

用户发起登出时，Store 先同步把远程撤销请求排入认证 Cookie 锁队列，再立即写入非敏感的 logout intent、禁用刷新、递增 session epoch、清空可见授权状态并跳转登录页。该意图同时写入 400 天有效的可读 `koi_logout_intent` SameSite Cookie 与可读回校验的 localStorage；storage event 和 BroadcastChannel 会同步清理已打开的其他标签页。其他标签收到广播后产生的新登录锁请求排在远程注销之后。远程请求使用本地失效前保留的 Bearer，并在真正取得锁、发出请求时读取最新 `koi_csrf`，因此可以撤销等待期间由其他标签刷新出的当前 Cookie 会话。任一 logout intent 持久层可用即可在刷新或浏览器重启后安全失败；Cookie API 被浏览器拒绝时不会阻断内存 Token、Pinia、路由或 Tabs 清理。

为完成服务端撤销，发起标签只为下一次登出请求保留一次性 Bearer/CSRF 快照；其他标签在失效时暂时保留共享 CSRF Cookie，直至该请求结束。由于另一个标签可能已经轮换 Refresh Cookie 并使发起标签的 Bearer 过期，注销契约允许后端以“Bearer+CSRF”或“当前 Refresh Cookie+CSRF”任一方式识别并撤销浏览器会话。服务端仍必须验证 CSRF，成功后同时撤销 Access/Refresh 会话并清除 Cookie。即使远程注销失败或 localStorage 被禁用，冷启动与受保护路由也不会使用残留的 HttpOnly refresh cookie 自动恢复会话。只有显式登录成功才会移除 logout intent 并重新启用刷新。

默认远程注销是尽力而为的客户端流程。若产品要求在“其他标签的 refresh 已在服务端并发执行”时也强保证撤销，后端必须使用稳定的浏览器会话或 Refresh Token Family 作为撤销单元；本脚手架的 logout intent 只保证客户端不会重新使用竞态后残留的 Cookie，不冒充分布式服务端撤销证明。

会话清理按动态路由、Tabs、菜单缓存与用户缓存逐项执行。动态路由会逐项尝试移除；Router 拒绝移除的顶层记录会立即离开 active 授权并进入 `pendingRemoval` 隔离集合，后续 reset 或新树注册前继续重试，不能成为不可追踪孤儿。单个清理步骤抛错会被记录，但不会阻断其余授权状态的失效。冷恢复在刷新前后也会校验 session epoch，不能覆盖或清除并发完成的新登录。并发触发的冷恢复共享同一个 `Promise<boolean>`，所有等待的路由守卫接收同一成功或失败结果，不能因为另一个恢复正在进行就误跳登录页。

冷会话恢复会重新获取菜单，避免同一用户在角色字符串不变时长期复用已经过期的授权菜单。同一授权代次的并发菜单初始化共享单一 Promise；请求完成后必须同时匹配 principal、session epoch 与授权代次才能提交菜单，阻止同一账号登出重登的 ABA 旧响应污染新会话。OpenAPI 将菜单建模为字段精确的“必须有组件且没有 children 的叶子”或“必须有非空 children 的容器”，并只接受可选前导斜杠、非空 ASCII unreserved 段组成的具体菜单路径；参数、通配符、百分号编码、query/hash 分隔符、空段与点段均会在契约和运行时安全失败，避免不可重载 landing、编码点段绕过静态保留路径，或具体 Tab 与授权模板分裂。角色过滤后运行时会丢弃显式空容器和坏叶子，并把失效 redirect 回退到首个仍有权限的子路由。动态路由 name 与完整 path 必须全树唯一，并与首次捕获的静态具体路径保持隔离。注册表按 Router 实例拆分 active、removable 与 pendingRemoval；批量添加失败会回滚本批已添加路由，回滚移除器失败也会进入隔离追踪。旧树卸载或新树注册失败时尝试完整恢复旧树，恢复失败则清空菜单、landing、Tabs、KeepAlive 与持久缓存，使下一次普通加载重新请求授权。新树成功提交后，Tabs 以 route name 加 Vue Router 默认大小写不敏感、非 strict 的路径语义收敛，已撤权或已改址页面不再保留。HMR、测试或多 Router 场景不会相互污染；侧栏通过递归菜单项渲染完整契约深度。

如需使用社区成熟的 JWT 拦截器包，请参阅 [`axios-auth-refresh` 集成方案](optional-axios-auth-refresh.md)。切勿与默认的 Handler 机制并行启用。

## 重试策略

`axios-retry` 实行集中式管理，在首次请求失败后最多重试两次。

| 维度     | 允许重试的场景                                         | 严禁重试的场景                                          |
| -------- | ------------------------------------------------------ | ------------------------------------------------------- |
| 请求方法 | GET、HEAD、OPTIONS                                     | POST、PUT、PATCH、DELETE 等写操作                       |
| 错误类型 | 无 HTTP 响应（网络异常）、HTTP 408, 429, 502, 503, 504 | 401 认证异常、其他 4xx/5xx 响应                         |
| 接口类型 | 常规安全读取接口                                       | operation 策略显式设置 `skipRetry`、已被取消/中止的请求 |

401 响应可能会被认证刷新流程重放一次，这不属于 `axios-retry` 的重试范畴。切勿仅凭“幂等”假设就将重试扩大到写操作；未来若需支持写请求重试，必须依赖后端的 Idempotency-Key 机制并配套专项测试。

重试拦截器位于错误规范化之前运行，以便直接检测原始 Axios 错误。只有当所有重试均告失败后，才会触发全局错误通知。

## 模块消费规范

推荐统一使用生成的客户端与类型：

```ts
import { unwrapData } from '@/core/api/generated-helpers'
import { getAuth } from '@/core/api/generated/auth/auth'
import type { LoginRequest, LoginResponse } from '@/core/api/generated/client.schemas'

const generatedAuthApi = getAuth()

export function login(payload: LoginRequest): Promise<LoginResponse> {
  return generatedAuthApi.authLogin(payload).then(unwrapData)
}
```

`src/core/api/` 下手写的 `ApiResponse<T>` 和请求辅助函数属于通用基础设施，不得作为各业务领域自行重新定义接口 DTO 的借口。分页结构等契约应定义在 OpenAPI 中，并在引入分页接口时由 Orval 统一生成。

## 验证矩阵

对契约、客户端、Mutator、身份认证、重试机制或 Mock 的任何修改，必须至少通过以下验证：

```bash
npm run api:verify
npm run package:verify
npm run type-check
npm run lint
npm run test
npm run test:coverage
npm run build
npm run test:e2e
```

核心回归测试套件包括 `tests/unit/auth-cookie-transaction.spec.ts`、`tests/unit/api-client.spec.ts`、`tests/unit/generated-request.spec.ts`、`tests/unit/auth-store.spec.ts`、`tests/unit/dynamic-routes.spec.ts`、`tests/unit/generated-menu-schema.spec.ts`、`tests/unit/sider-menu.spec.ts`、`tests/unit/verify-api-generated.spec.ts` 与 `tests/unit/verify-package-files.spec.ts`。覆盖率门槛由 `vitest.config.ts` 强制执行。Playwright 测试基于内置 Mock 中间件覆盖登录后 CSRF Cookie 保留、登录重复提交单飞、Token 刷新、远程登出成功/失败、延迟旧注销与跨标签重新登录的 Cookie 顺序、刷新持锁时的立即本地登出及最新 CSRF 撤销、旧凭证撤销、菜单失败重试、动态路由与布局外壳全流程；各认证场景必须独立执行，不能因前序用例失败而被串行跳过。
