# 变更日志

本项目的所有重大变更均记录于此。当前工作在正式提交与发布前均归属于未发布（Unreleased）状态。

## [Unreleased]

- 新增浏览器、路由与请求诊断、限长本地快照和性能验证。保留现有授权与重试边界。

## [1.0.0] - 2026-08-24

### 新增特性（Added）

- 支持 Node.js 24.19.0 LTS 与 npm 11.17.0 作为本地及 CI 推荐与锁定的工具链基线。
- 引入 Orval 8.25 基于 `tags-split` 模式生成 Axios 客户端、共享 Mutator、自动生成 DTO 以及 `api:generate` / `api:verify` 漂移检查门禁。
- 建立集中式 `axios-retry` 安全读取重试策略、可注入的 Token 刷新机制、CSRF 防护机制，以及可选的 `axios-auth-refresh` 集成方案指引。
- 完善跨平台 Playwright 测试启动机制与 GitHub Actions 自动化质量门禁。
- 增加 session epoch、完整会话失效 Handler、logout intent 与一次性登出凭据快照，覆盖旧响应隔离和远程注销失败场景。
- logout intent 同时使用可读回校验的 localStorage 与 SameSite Cookie，并通过 storage event/BroadcastChannel 同步其他标签页。
- 为 OpenAPI 认证端点增加复用的 401、403、422、429 与默认错误响应，并为 Vitest 增加覆盖率下限。

### 变更优化（Changed）

- Access Token 仅保存在内存中；生产环境中 Refresh Cookie 维持浏览器管理并设为 HttpOnly。
- 当用户身份变更或会话失效时，自动重置权限菜单、动态路由与标签页（Tabs）。
- 登出接口契约及内置 Mock 中间件要求 CSRF 防护，并可通过当前 Bearer 或 Refresh Cookie 撤销浏览器会话。
- API 成功与错误响应解包统一采用“安全失败（Fail-closed）”策略；畸形信封不再信任业务错误码，并在全局通知渲染异常时保留原始 `ApiError`。
- Orval 通过 `override.operations` 显式选择公开认证、登出与受保护请求 Mutator；Axios Base URL 统一为 `/api/v1`，不再由 Mutator 拼接版本前缀。
- 冷会话恢复时重新获取权限菜单；动态路由注册表改为按 Router 实例隔离。
- 动态菜单契约区分可渲染叶子与非空容器；权限过滤后重新验证子路由与 redirect。
- 动态菜单的叶子/容器 Schema 改为可被 Orval 精确生成的互斥字段结构；侧栏菜单改为递归渲染任意契约深度。
- 登录认证提交与权限菜单初始化改为独立边界；菜单暂时不可用时保留有效会话并进入可重试的 503 页面。
- 登录、刷新与登出改为通过 Web Locks 跨标签严格串行修改共享 Cookie；Web Locks 不可用时，登录/刷新在请求前安全失败，登出仍立即清理本地状态但不发送无锁远程请求。
- 内置 Mock 改为独立会话模型，刷新与登出会真正撤销旧 Access Token、Refresh Cookie 与 CSRF 凭证。
- 明确 npm 包为完整脚手架源码快照而非运行时库或 CLI，并补充仓库、问题追踪、主页及公开 registry 发布元数据。

### 问题修复（Fixed）

- 修复刷新后重放请求再次返回 401 时仅清理 HTTP Token、未清理 Pinia 用户、菜单、动态路由与 Tabs 的问题。
- 修复旧会话延迟 401 可能刷新、清除、跳转或通知新会话的问题，并阻止跨来源绝对 URL 接收认证与 CSRF 请求头。
- 修复跨来源绝对 URL 的 401 仍可能刷新并清除主 API 会话的问题；此类请求现在同时关闭 Cookie、失效跳转与全局通知。
- 修复请求级外域 `baseURL` 可重定义可信 API 来源并泄漏 Bearer、CSRF 与 Cookie 的问题；可信 origin 现在在客户端创建时冻结。
- 修复旧请求等待刷新期间切换会话后仍可能清除新会话，以及冷恢复等待刷新时可能覆盖并发登录的问题。
- 修复动态路由清理抛错会中断用户、菜单与 Tabs 失效的问题；各清理步骤现在独立执行并记录异常。
- 修复 Cookie API 抛错会中断登出/失效，以及 logout intent Cookie 仅在浏览器会话内有效的问题；持久标记现覆盖 400 天并使其他标签页立即离开受保护页面。
- 修复远程登出失败后残留 HttpOnly Refresh Cookie 可在冷启动恢复会话的问题；显式登录成功前持续禁止自动刷新。
- 修复远程注销前过早清除双提交 CSRF Cookie，以及 Mock 注销后旧凭证仍可能有效的问题。
- 修复其他标签轮换 Refresh Cookie 后，发起标签使用旧 Bearer 导致远程注销 401 的问题；双标签 E2E 现强制断言注销 200 且轮换后的 Access/Refresh 均失效。
- 修复 OpenAPI 未声明运行时实际强制要求的 `koi_csrf` Cookie；refresh/logout 现完整声明 Cookie+Header 双提交 CSRF。
- 修复重叠登录请求在浏览器应用乱序 `Set-Cookie` 后造成 Access Token 与 Refresh/CSRF Cookie 分属不同会话的问题；同一 Store 现在只允许一个登录 HTTP 请求。
- 修复旧标签延迟注销响应及其本地清理会删除另一标签新登录 Cookie 的问题；新登录会等待旧认证 Cookie 事务完整结束。
- 修复注销等待其他标签刷新锁时仍保留已认证界面和刷新能力的问题；远程撤销会先入锁队列，本地状态立即失效，并在真正发出请求时使用最新 CSRF。
- 修复并发冷恢复的后续调用被错误判定为失败并跳转登录页、冷恢复响应覆盖新会话，以及过期登录错误污染当前界面的问题。
- 修复登录成功后的路由导航异常被误报为用户名或密码登录失败的问题。
- 修复 OpenAPI、运行时信封与 Mock 对 `requestId`、无效凭据 HTTP 状态和错误响应定义不一致的问题，包括 HTTP 错误信封缺少 `requestId` 时仍被客户端信任的问题。
- 修复 `api:verify` 可接受未暂存 contract/Orval/Prettier/生成工具配置与已暂存 generated 组合的问题。
- 修复登录错误双 Toast、通知桥测试只验证“不抛异常”和登出 E2E 未断言服务端响应的问题。
- 修复登录成功后旧会话清理误删新 `koi_csrf` Cookie，导致立即登出、页面重载和双标签恢复返回 401 的问题。
- 修复动态菜单加载失败被误报为凭据登录失败并留下未定义半登录界面，以及串行 E2E 遮蔽后续认证回归的问题。
- 修复动态路由移除异常后注册表残留、同一账号跨 session epoch 的旧菜单 ABA 覆盖，以及并发菜单请求导致菜单树与 Router 注册结果分裂的问题。
- 修复动态路由批量添加中途失败会残留部分路由并被误判为加载完成的问题；失败批次现在逆序回滚，回滚移除器自身失败的记录也会进入 `pendingRemoval` 隔离集合，后续可继续清理并完整重试。
- 修复动态路由移除失败后残留授权路由无法追踪、且与当前授权共用注册表被误判为有效的授权 fail-open 问题；注册表现在拆分当前授权（active，含嵌套子路由全名）、待卸载顶层路由与隔离待清理（pendingRemoval）三个集合——会话失效时当前授权立即作废，移除失败的路由转入隔离集合保留追踪，守卫与菜单加载均不将其视为有效授权，后续清理与新树注册前自动重试。
- 修复后端菜单不含 dashboard 时根路由与登录页重定向落入空白布局的问题；落地页改为按授权菜单顺序解析第一个可见可执行叶子路由（隐藏容器整棵子树不参与），根路由重定向、登录页重定向与 Tabs 固定首页均不再硬编码 `dyn:dashboard`，且 `setHomeRouteName` 会重算已有标签的可关闭状态。
- 修复动态路由树缺乏契约校验的问题；现在 OpenAPI 与运行时只接受可选前导斜杠、非空 ASCII unreserved 段组成的具体菜单路径，参数、通配符、百分号编码、query/hash 分隔符、空段与点段均安全失败，避免不可重载 landing、编码点段绕过静态保留路径以及具体 Tab/模板路径分裂；同时强制全树 route name 与解析后的大小写不敏感 path 唯一，且不得占用 `/login`、`/403` 等静态具体路径。
- 修复强制刷新权限菜单与普通加载可并发提交、以及旧树卸载或新树注册失败后 Router 与菜单/landing/Tabs 状态分裂的问题；菜单加载现在按会话上下文严格串行（强制调用排在在途加载之后重新评估），成功才原子替换路由与菜单缓存。失败时仅在旧树完整恢复后保留旧描述，恢复失败则安全清空菜单、landing、Tabs、KeepAlive 与持久缓存，使下一次普通加载重新请求授权；成功刷新会按 route name 与 Vue Router 默认大小写不敏感、非 strict 的路径语义删除已撤权或已改址的 Tabs/KeepAlive。全 hidden 菜单因无可达落地页安全失败。
- 修复显式空 `children` 被降级为可执行叶子、生成的叶子类型仍暴露 `children`，以及三级菜单无法在侧栏展示的问题。
- 修复 Axios 通过 URL 字符串识别刷新/登出策略的问题；禁止重试与登出凭据快照改由 Orval operation Mutator 显式声明。
- 修复 Vite vendor 分包按绝对路径子串匹配，导致仓库目录名中的 `vue` 把无关依赖错误归入 Vue chunk 的问题。
- 增加 npm `files` 发布白名单与 `package:verify` 门禁，排除本地自动生成声明，并拒绝 `.omx`、构建/测试产物或任何 Git 未追踪文件进入公开包。

### 移除清理（Removed）

- 移除手写的重试辅助函数以及未使用的手写 `PageResult<T>` API DTO。
- 移除对 `@tanstack/vue-query` 与 `axios-auth-refresh` 的默认依赖。

### 验证情况（Verification）

- 当前最终暂存候选的 `api:verify`、`package:verify`（105 个已追踪发布文件）、格式化、类型检查、Lint、生产构建、Playwright 14/14 与依赖审计（0 漏洞）均通过；发布清单不含本地状态、自动生成声明、构建或测试产物。
- Vitest 16 个文件、135 个测试通过；覆盖率为 statements 64.15%、branches 63.04%、functions 43.51%、lines 65.70%，高于仓库当前强制下限。
- GitHub Actions workflow 已配置执行同类门禁；远端执行结果须以本批变更提交并推送后的实际 Actions 记录为准，当前本地验证不等同于远端 CI 或发布证据。
