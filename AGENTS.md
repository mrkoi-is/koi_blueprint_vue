# 仓库操作与开发规范

本文档适用于参与此仓库开发的所有贡献者与 Coding Agent。请保持每次变更精简、易于审查，并附带可执行的验证证据。在工作区存在未暂存的改动时，请注意保留无关代码。

## 单一事实来源（Sources of truth）

- `contracts/openapi.yaml`：后端 API 接口及传输层 DTO 的唯一定义源。
- `orval.config.ts`：代码生成客户端行为与配置的唯一定义源。
- `src/core/api/client.ts`：通用的 Axios 实例、认证、重试与全局错误处理策略的唯一归属。
- `src/core/api/auth-cookie-transaction.ts`：登录、刷新与登出共享 Cookie 的跨标签串行化边界。
- `src/core/api/mutator.ts`：将 Orval 生成的请求适配到通用 Axios 客户端的桥梁。
- `src/core/styles/tokens.ts`：Ant Design Vue 主题 Token 自定义配置的归属。
- 本文档（`AGENTS.md`）：项目开发与贡献约束的总控；详细的 API 行为规范记录在 [`docs/api-client.md`](docs/api-client.md)。

当文档与可执行代码或测试发生冲突时，应核实实际代码实现，在同一变更中修正文档，并明确说明差异。

## 架构规范

- 使用 Vue 3 Composition API 与 `<script setup lang="ts">`；严禁引入 Options API 模块。
- 业务代码严格放在 `src/modules/<domain>/` 目录下，包含其专用视图、Store、路由与轻量 API 适配器。禁止创建全局业务层级的 `src/views/` 或 `src/api/` 目录。
- 跨模块基础设施置于 `src/core/`，领域无关的通用可复用代码置于 `src/shared/`。
- 优先使用 Ant Design Vue 组件及其主题 Token。严禁添加临时的 `.ant-*` 样式覆盖。
- 在 Ant Design Vue 应用上下文内统一使用 `@/shared/composables/useMessage` 中的 `useMessage()`；不要使用静态消息/通知 API。
- 文本输入框默认初始值应使用 `''`。仅在确实需要三态（tri-state）时才使用 `null`。
- 端到端测试选择器请使用 role、可见文本或 `data-testid`；禁止通过 `.ant-*` 类名定位元素。

## OpenAPI 与 HTTP 规范

- 新增或修改接口与 DTO 时，必须先修改 `contracts/openapi.yaml`。
- 每次修改契约后必须执行 `npm run api:generate`。契约文件与 `src/core/api/generated/` 下的生成产物必须一并提交。
- 严禁手动编辑生成的代码文件，严禁在业务模块中重复声明生成的请求/响应 DTO。可在模块适配器中按需重新导出（re-export）生成类型以封装公共边界。
- 业务模块通过本地轻量的 `api.ts` 适配器消费生成的 Axios 客户端。直接导入 Axios 的行为仅限在 `src/core/api/` 基础设施或经明确文档说明的备选客户端中出现。
- 保持 Orval 配置为 `client: 'axios'`、`mode: 'tags-split'` 以及自定义 Mutator。受保护操作使用默认 `generatedRequest`，登录/刷新/登出必须通过 `override.operations` 显式选择对应策略；不得在 Mutator 中通过 URL 字符串猜测认证策略。本脚手架有意不引入 `@tanstack/vue-query`。
- 在 `api:generate` 脚本中执行生成文件的 Prettier 格式化。Orval 8.25 不再使用已废弃的 `output.prettier` 选项。

## 身份认证与重试策略

- Access Token 仅保存在内存中。严禁将其持久化到 localStorage、sessionStorage、IndexedDB 或前端可读 Cookie 中。
- 默认 Token 刷新机制由可注入的 `setAuthRefreshHandler()` 契约接管。刷新与完整会话失效处理器必须成对注册；该机制会自动合并并发刷新请求，且对失败请求最多重放一次。
- 登录、刷新与登出请求必须通过 `runAuthCookieTransaction()` 和 Web Locks 串行修改同一浏览器 Cookie jar。Web Locks 是明确的浏览器支持基线；API 不可用时登录/刷新必须在请求前安全失败，登出只允许完成本地失效，严禁发送无锁远程请求或仅用响应后的 epoch/attempt 判断处理 `Set-Cookie` 竞态。
- 同一 Auth Store 只能存在一个登录 HTTP 请求；重叠调用必须在发请求前拒绝。冷会话并发恢复必须共享同一 Promise，不得将后续调用直接判定为失败。
- 显式登录成功后必须通过 `replaceAuthSession()` 原子替换内存会话；严禁在登录响应后调用会删除新 CSRF 凭证的 `clearAuthState()`。认证提交、登录后导航与菜单初始化属于不同边界，菜单失败或导航失败不得误报为凭据错误。
- 受保护请求必须记录发出时的会话 epoch，并在等待刷新结束后再次校验。旧会话延迟返回的 401 只能拒绝原请求，不得刷新、清理、跳转或通知当前新会话。
- 跨来源绝对 URL 必须关闭凭证携带，且不得进入主 API 的刷新、会话失效、登录跳转或全局通知流程。
- 登出必须先把远程撤销排入认证 Cookie 锁队列，再立即禁用刷新、清空可见授权状态、持久化并广播 logout intent；不得等待锁获取或远程响应后才执行本地失效。等待中的新登录必须排在旧注销响应和凭据清理之后。远程注销使用预先保留的 Bearer 与取得锁时的最新 CSRF，并允许服务端以当前 Refresh Cookie+CSRF 处理跨标签轮换后的过期 Bearer。无论远程注销是否成功，持久化标记都必须阻止冷启动 Cookie 刷新，直到显式登录成功。
- `requestId` 是成功与错误响应信封的必填字段；运行时信封校验必须与 OpenAPI 保持一致并安全失败。
- 基于 Cookie 认证的写操作统一使用可读的 `koi_csrf` 校验 Cookie 与 `X-CSRF-Token` 请求头；在生产环境中，Refresh Token 本身应设置为 HttpOnly、Secure 与 SameSite。
- 刷新机制必须保持单一所有者。切勿将默认 Handler 与 `axios-auth-refresh` 混用；可选的替代模式请参阅 [`docs/optional-axios-auth-refresh.md`](docs/optional-axios-auth-refresh.md)。
- `axios-retry` 仅允许对 GET、HEAD 或 OPTIONS 请求在发生网络故障或 HTTP 408、429、502、503、504 时最多重试两次。严禁对写操作、Token 刷新请求、已取消请求或 `401` 响应进行重试。

## 运行时与依赖管理

- 必须使用 Node.js 24 LTS。`.nvmrc` 锁定为 `24.19.0`，`package.json` 要求 `>=24.11.0 <25`，npm 工具链通过 `packageManager` 锁定。
- 本地干净校验与 CI 必须使用 `npm ci`。依赖变更时必须一并提交 `package-lock.json`。
- 当 Node 原生能力或现有工具足以满足需求时，不要随意引入第三方依赖。
- 主版本升级需独立评审；兼容 Node 24 是必要条件而非充分条件。
- `axios-auth-refresh` 为可选方案，`@tanstack/vue-query` 默认不引入。未经明确架构决策请勿擅自引入。
- 依赖升级与安全审计门禁请严格遵循 [`docs/dependency-policy.md`](docs/dependency-policy.md)。

## 验证流程

日常开发过程中执行最小相关验证环；在宣告任务完成前，必须完整通过以下适用的仓库门禁：

```bash
npm run api:verify
npm run package:verify
npm run format:check
npm run type-check
npm run lint
npm run test
npm run test:coverage
npm run build
```

涉及认证、路由、应用 Shell 外壳、Mock、环境变量行为或核心用户流程的变更，必须执行 `npm run test:e2e`。涉及依赖或运行时变更时，必须执行 `npm audit` 与干净的 `npm ci`。

对每个门禁的执行结果应明确汇报为 passed（通过）、failed（失败）或 not run（未运行）。生成代码漂移检查、单元测试、构建和浏览器端到端测试均属于独立的验证证据，不可混为一谈。

`api:verify` 与 `package:verify` 都以 Git 索引中的精确候选为边界。前者要求契约、生成输入与生成产物一并暂存；后者拒绝任何将进入 npm 包但尚未由 Git 索引追踪的文件。若当前共享工作区不适合暂存，请在隔离的全追踪候选副本中执行这两项门禁，不得放宽校验。

## 文档维护

- 凡涉及功能行为、命令脚本、环境变量、依赖项或架构规则的变更，必须同步更新 README 及 `docs/` 或 `contracts/` 下的相关文档。
- 凡涉及用户可见行为、依赖/运行时、契约或架构变更，必须同步更新 [`CHANGELOG.md`](CHANGELOG.md)；在正式发版前记录在 `Unreleased` 章节下。
- 坚持以实际执行证据为准进行客观陈述，避免主观性等级评分或“零缺陷”等武断说法。
- 确保所有 Markdown 内部相对链接有效，并在交付前使用 Prettier 格式化文档。

## 性能诊断入口

卡顿、延迟、内存增长或回归验证时读取 `.codex/skills/performance-review/SKILL.md`。本地脚本和平台测量分别判定。
