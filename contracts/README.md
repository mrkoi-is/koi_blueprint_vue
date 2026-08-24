# OpenAPI 契约编写指南

`openapi.yaml` 是本脚手架唯一的后端接口契约事实来源。Orval 会据此自动生成请求函数与传输层 DTO；业务模块直接消费这些生成产物，避免在前端维护平行的冗余类型定义。

示例契约基于 OpenAPI 3.0.3 规范，目前涵盖了浏览器认证、当前用户信息、用户登出以及动态菜单等接口。

## 契约编写准则

- **唯一业务领域标签**：为每个 API 操作指定且仅指定一个业务领域 `tag`。`tags-split` 模式将依据该标签决定生成的客户端目录。
- **稳定的 `operationId`**：为每个接口定义唯一且稳定的 `operationId`，它直接决定生成的客户端方法名称。
- **定义复用 Schema**：在 `components.schemas` 中定义可复用的请求与响应对象，并通过 `$ref` 引用。
- **建模完整响应结构**：规范建模完整的响应报文结构，包含标准字段 `code`、`message`、`requestId`、可选的错误上下文以及业务载荷 `data`。
- **业务状态码约定**：业务成功响应必须使用 `code: OK`。自定义 Mutator 会将非 `OK` 的业务状态码统一转换为 `ApiError`，即使 HTTP 状态码为 2xx。
- **完整声明错误传输**：为操作复用声明 401、403、422、429 与 `default` 错误响应。无效凭据使用 HTTP 401；不要只在 Mock 或后端实现中隐式返回契约未声明的错误状态。
- **要求链路标识**：成功与错误信封均必须提供字符串 `requestId`。运行时客户端会对缺失字段的响应安全失败。
- **双提交 CSRF**：刷新与注销必须同时提供可读 `koi_csrf` Cookie 和 `X-CSRF-Token` Header，服务端需验证两者相等且属于当前会话。
- **注销浏览器会话**：`/auth/logout` 必须校验上述双提交 CSRF，并允许通过当前 Bearer 或当前 Refresh Cookie 识别会话，以覆盖其他标签页已轮换 Bearer 的场景；成功后必须撤销 Access/Refresh 凭证并清除会话 Cookie。
- **显式声明安全策略**：在契约中明确声明接口的认证与 CSRF 要求。公开无需认证的接口应显式声明 `security: []`。
- **菜单必须可执行**：动态菜单使用互斥的叶子/容器联合类型。叶子必须声明非空 `component` 且没有 `children`；容器必须声明至少一个 `children`，可选声明布局组件。菜单 `path` 只接受可选前导斜杠、非空 ASCII unreserved 段组成的具体路径；参数、通配符、百分号编码、query/hash 分隔符、空段与点段不属于本契约。分支专属字段直接定义在各自 Schema 中，保证 Orval 生成类型保持精确。运行时仍会拒绝显式空子节点，并在权限过滤后重新验证空容器、路径和 redirect。
- **避免在路径中硬编码网关前缀**：不要在 path 中硬编码 `/api/v1`。OpenAPI `servers` 与 `VITE_API_BASE_URL` 统一描述默认 `/api/v1` Base URL，生成操作继续使用 `/auth/...` 相对路径，Mutator 不负责拼接版本号。

## 代码生成

```bash
npm run api:generate
```

该命令将依次执行：

1. 校验并读取 `contracts/openapi.yaml`；
2. 以 `client: 'axios'` 和 `mode: 'tags-split'` 配置运行 Orval；
3. 清理 Orval 管理的历史生成产物；
4. 在 `src/core/api/generated/` 下生成各标签对应的客户端代码；
5. 在 `src/core/api/generated/client.schemas.ts` 中生成公共 DTO 类型；
6. 使用 Prettier 自动格式化所有生成的 TypeScript 代码。

请勿手动修改生成目录下的文件，也不要在生成目录内放置手写的工具函数。Orval 的 `clean: true` 配置会在重新生成时自动清理非生成文件。

所有生成的请求代码必须通过 `src/core/api/mutator.ts` 代理至集中式 Axios 客户端。受保护操作使用默认 Mutator，登录、刷新与登出通过 `orval.config.ts#override.operations` 显式选择策略。严禁通过独立 Axios 实例或 URL 字符串猜测绕过统一边界。

## 消费生成的类型与接口

推荐在业务模块内使用本地轻量适配器，避免将传输层原始响应直接泄露给视图或 Store：

```ts
import { unwrapData } from '@/core/api/generated-helpers'
import { getAuth } from '@/core/api/generated/auth/auth'
import type { LoginRequest, LoginResponse } from '@/core/api/generated/client.schemas'

const generatedAuthApi = getAuth()

export function login(payload: LoginRequest): Promise<LoginResponse> {
  return generatedAuthApi.authLogin(payload).then(unwrapData)
}
```

允许在领域适配器中按需重新导出（re-export）生成的 DTO。但严禁手动重新手写定义相同结构的 DTO，以防产生潜在的代码与契约漂移。

## 漂移校验门禁（Drift Gate）

```bash
npm run api:verify
```

该校验门禁会重新生成客户端代码，要求契约、`orval.config.ts`、`package.json`、`package-lock.json` 与 Prettier 配置均处于 Git 追踪状态且没有未暂存修改，对比重新生成的结果与 Git 暂存区索引，并在发现未追踪的生成文件时直接报错。在 CI 环境中，它会在干净检出的环境中执行。在本地开发时，请在最终验证前将契约、受影响的生成输入与生成代码一并暂存（`git add`）；“未暂存生成输入 + 已暂存 generated”会明确失败。

请将以下内容作为单一原子变更一并提交：

- `contracts/openapi.yaml`；
- 本次修改的 `orval.config.ts`、`package.json`、`package-lock.json`、`.prettierrc.json` 或 `.prettierignore`；
- `src/core/api/generated/` 目录下受影响的生成文件；
- 模块适配器及业务调用方代码；
- 相关的单元测试、Mock 与端到端测试用例。

关于 Mutator 参数标志、身份认证、重试策略及完整验证矩阵，请参阅 [`docs/api-client.md`](../docs/api-client.md)。
