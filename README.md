# Koi Blueprint Vue

面向中大型中后台管理系统的企业级 Vue 3 前端脚手架。本项目将领域导向模块化架构与 OpenAPI 契约驱动的 Axios 客户端、明确的认证安全边界以及可复现的 Node.js 工具链深度结合。

## 功能特性

- **领域驱动架构**：划分 `core`、`shared` 与高内聚的独立业务模块（`modules`）。
- **契约优先 API**：基于 OpenAPI 规范，使用 Orval 按标签拆分（`tags-split`）生成 Axios 客户端与 DTO，配合自定义 Mutator。
- **集中式 HTTP 策略**：仅内存存储 Access Token、会话 epoch 隔离、跨标签认证 Cookie 事务、可注入的刷新与完整失效处理器、登出恢复抑制、双重提交 CSRF 防护、统一错误模型及安全读取请求自动重试。
- **动静路由支持**：通过 `VITE_ROUTE_MODE` 支持后端动态菜单权限路由或纯前端静态路由。
- **后台管理系统外壳**：集成权限指令、KeepAlive 多标签页、全局搜索与 Ant Design Vue 主题 Token，并预置 vue-i18n 实例及中英文语言包接入点。
- **可执行质量门禁**：严格的 TypeScript 类型检查、ESLint、Prettier、Vitest、Playwright、OpenAPI 漂移校验（Drift verification）与 npm 安全审计支持。

## 技术栈

| 分层         | 技术选型                                             |
| ------------ | ---------------------------------------------------- |
| 核心框架     | Vue 3（Composition API，`<script setup lang="ts">`） |
| 构建工具     | Vite 8                                               |
| 开发语言     | TypeScript（Strict 模式）                            |
| 状态管理     | Pinia                                                |
| UI 组件库    | Ant Design Vue 4                                     |
| HTTP 通信    | Orval 8 + Axios + `axios-retry`                      |
| 路由方案     | Vue Router 5（基于 route-meta 守卫）                 |
| Mock 方案    | 零额外运行时依赖的 Vite 开发中间件                   |
| 自动化测试   | Vitest（单元测试） + Playwright（E2E 端到端测试）    |
| 代码质量规范 | ESLint Flat Config · Prettier · Husky · lint-staged  |

## 快速上手

要求使用 Node.js 24 LTS（版本范围 `>=24.11.0 <25`）。本仓库已在 `.nvmrc` 中锁定经完整验证的本地版本 `24.19.0`，并在 `package.json` 中锁定 npm `11.17.0`。

```bash
nvm use
npm ci
cp .env.example .env.local
npm run dev
```

在浏览器中打开 <http://localhost:5173>。在默认的本地 Mock 配置下，可使用账号 `admin` / 密码 `admin` 登录。

生产构建：

```bash
npm run build
npm run preview
```

在升级依赖包或 Node.js 运行时之前，请参阅 [依赖与 Node.js 策略](docs/dependency-policy.md)。

### npm 发布形态

`koi-blueprint-vue` 的公开 npm 包用于分发完整、可审计的脚手架源码快照，不是供业务应用作为运行时依赖导入的组件库或 CLI，因此不声明 `main`、`exports` 或 `bin`。包内容由 `package.json#files` 与 `npm run package:verify` 锁定。npm 打包规范不会携带 `package-lock.json`；需要可复现运行或二次开发时，应检出对应的 Git tag 并按上面的 Node.js 版本要求执行 `npm ci`，不能把 registry 压缩包当作锁定依赖的仓库 checkout。

## 命令脚本

| 脚本命令                 | 用途说明                                                |
| ------------------------ | ------------------------------------------------------- |
| `npm run dev`            | 启动 Vite 本地开发服务器。                              |
| `npm run build`          | 执行类型检查并构建生产打包产物。                        |
| `npm run preview`        | 在本地预览生产构建产物。                                |
| `npm run type-check`     | 执行 `vue-tsc --noEmit` 进行 TypeScript 类型检查。      |
| `npm run lint`           | 对整个工作区运行 ESLint 代码检查。                      |
| `npm run lint:fix`       | 运行 ESLint 并自动修复可安全修复的问题。                |
| `npm run format`         | 使用 Prettier 格式化源码与文档。                        |
| `npm run format:check`   | 检查代码与文档格式（不直接修改文件）。                  |
| `npm run test`           | 执行一次 Vitest 单元测试。                              |
| `npm run test:coverage`  | 执行 Vitest 单元测试并强制执行仓库覆盖率下限。          |
| `npm run test:e2e`       | 基于已构建的预览服务运行 Playwright 端到端测试。        |
| `npm run api:generate`   | 根据 OpenAPI 契约重新生成并格式化 Axios 客户端代码。    |
| `npm run api:verify`     | 校验生成的 API 代码是否存在未追踪文件或与契约发生漂移。 |
| `npm run package:verify` | 审计 npm 清单并拒绝未追踪、本地状态或生成产物。         |

## 架构设计

```text
src/
├─ core/                跨模块应用基础设施
│  ├─ api/              Axios 客户端、Orval Mutator、生成的客户端与 DTO
│  ├─ i18n/             国际化语言包与配置
│  ├─ router/           Vue Router、路由守卫、动态路由、RouteMeta 类型
│  ├─ store/            全局应用状态管理
│  └─ styles/           样式重置与 Ant Design Vue 主题 Token
├─ shared/              可复用、与业务领域无关的基础构建块
│  ├─ components/       页面与状态基础组件
│  ├─ composables/      通用 UI 与请求组合式函数
│  ├─ directives/       通用自定义指令（如权限指令）
│  └─ utils/            存储与格式化工具函数
├─ modules/             高内聚的业务领域模块
│  ├─ auth/             认证 API 适配器、Store、视图与路由
│  ├─ dashboard/        仪表盘领域模块
│  ├─ layout/           应用主框架 Shell
│  └─ system/           系统管理领域模块（用户、角色）
├─ App.vue              Ant Design Vue 全局 Provider 与 RouterView
└─ main.ts              应用入口与启动引导
```

项目规范定义于 [AGENTS.md](AGENTS.md)。API 的具体设计与迁移准则请参阅 [API 客户端架构](docs/api-client.md)。

核心开发约束如下：

- 在 `contracts/openapi.yaml` 中定义接口与 DTO，随后运行 `npm run api:generate` 生成代码。
- 业务模块统一消费生成的客户端与类型。严禁在业务层重复手写 DTO 或手动修改 `src/core/api/generated/` 下的文件。
- 将认证、重试、响应解包与全局错误处理统一收敛在集中式客户端与自定义 Mutator 中。
- 自动重试最多执行 2 次，且仅针对 GET、HEAD 或 OPTIONS 请求的网络/临时故障。严禁对写操作、Token 刷新请求或 `401` 响应进行重试。
- 默认保持可注入的 Refresh Handler 与完整会话失效 Handler，受保护请求通过 session epoch 隔离旧会话响应；除非项目明确切换至 [可选的 `axios-auth-refresh` 集成方案](docs/optional-axios-auth-refresh.md)，刷新机制必须保持单一所有者。
- 登录、刷新与登出均通过 Web Locks 跨标签独占事务修改共享 Cookie；生产环境必须使用支持 Web Locks 的现代浏览器并通过 HTTPS 提供安全上下文。API 不可用时，登录/刷新在 HTTP 请求前安全失败，登出仍立即清理本地状态但不发送无锁远程请求。同一 Auth Store 的重叠登录只允许发出一个 HTTP 请求，冷会话并发恢复共享同一 Promise。
- 显式登录通过原子会话替换接纳新 Token，必须保留登录响应写入的 Refresh/CSRF Cookie；认证提交、登录后导航与菜单初始化分别处理，菜单暂时不可用时进入可重试的错误页而不是误报凭据失败。
- 动态菜单叶子必须声明组件且不得携带 `children`，容器必须声明非空子节点；菜单路径必须是可选前导斜杠、非空 ASCII unreserved 段组成的具体路径，不支持参数、通配符、百分号编码、query/hash 分隔符、空段或点段。显式空子节点会安全失败，角色过滤后会重新校验容器与 redirect。动态路由 name 与完整 path 必须在全树唯一，且不得占用静态具体路径。路由批量注册失败时会回滚已添加项；回滚或卸载失败的物理记录会被隔离追踪，不能进入 active 授权。权限树替换失败时仅在旧树完整恢复后保留旧描述，否则清空菜单、landing、Tabs 与缓存并在下次重试重新拉取。成功替换后按 route name 与 Vue Router 默认大小写不敏感、非 strict 的路径语义删除已撤权或已改址的 Tabs/KeepAlive。侧栏递归渲染任意契约深度，并发菜单初始化共享单一 Promise，提交结果前同时校验 principal、session epoch 与授权代次。
- API 客户端在实例创建时冻结可信来源。跨来源绝对 URL 或请求级外域 `baseURL` 覆盖均不携带 Authorization、CSRF、Cookie，也不参与主 API 的刷新、失效、跳转或全局通知生命周期。
- 用户明确登出时先把远程撤销排入认证 Cookie 锁队列，再立即清除可见授权状态，并以已验证的 localStorage 加 400 天 SameSite Cookie 记录非敏感 logout intent；跨标签页同步失效并跳转登录页。新登录会排在旧注销响应及其 Cookie 清理之后，避免旧响应删除新会话。远程注销使用预先保留的 Bearer 与取得锁时的最新 CSRF，并允许后端在其他标签已轮换 Bearer 时通过当前 Refresh Cookie+CSRF 撤销浏览器会话。显式登录成功后才移除标记并重新启用刷新。
- Orval 通过 `override.operations` 为登录、刷新与登出选择显式 Mutator 策略，避免依赖 URL 字符串推断。
- npm 发布内容由 `package.json#files` 白名单和 `npm run package:verify` 双重约束；清单中的每个文件都必须已被 Git 索引追踪，自动生成声明、本地 `.omx` 状态、构建目录与测试报告不得进入发布包。
- 默认不引入 `@tanstack/vue-query`；Orval 客户端明确使用命令式 `axios`。
- 领域业务代码应严格内聚在所属业务模块内；严禁创建全局业务层级的 `src/views` 或 `src/api`。
- 主题定制优先使用 Ant Design Vue 主题 Token；端到端测试中使用稳定的 role、可见文本或 `data-testid` 属性定位元素。

## API 生成工作流

```bash
# 1. 编辑规范的 OpenAPI 契约文件
$EDITOR contracts/openapi.yaml

# 2. 按标签拆分重新生成 Axios 客户端与 DTO
npm run api:generate

# 3. 适配并测试，随后将完整提交候选一并暂存
git add contracts/openapi.yaml src/core/api/generated
# 若本次修改了 Orval、Prettier 或生成工具版本，也须暂存对应配置/清单
git add orval.config.ts package.json package-lock.json .prettierrc.json .prettierignore
# package:verify 会拒绝任何进入 npm 包但尚未由 Git 索引追踪的文件
git add <本次提交的其他源码、测试、脚本与文档>

# 4. 验证重新生成与 Git 索引保持完全一致（无漂移）
npm run api:verify
npm run package:verify
npm run type-check
npm run test
```

务必将契约、生成代码及受影响的生成输入作为单个原子提交一起提交。GitHub Actions CI 工作流会在全新环境中执行 API 漂移与 npm 发布清单门禁。更多细节请参阅 [contracts/README.md](contracts/README.md)。

## 环境变量

| 变量名              | 取值示例             | 用途说明                                                           |
| ------------------- | -------------------- | ------------------------------------------------------------------ |
| `VITE_APP_TITLE`    | 字符串               | 文档标题与应用系统品牌名称。                                       |
| `VITE_API_BASE_URL` | 路径或绝对 URL       | Axios 请求基础路径；默认 `/api/v1`，由本地 Vite 代理或 Mock 拦截。 |
| `VITE_USE_MOCK`     | `"true"` / `"false"` | 本地启动时是否启用内置 Vite Mock 中间件。                          |
| `VITE_ROUTE_MODE`   | `static` / `dynamic` | 使用前端静态路由或加载认证后的后端动态菜单。                       |

`.env.development` 默认启用静态路由与本地 Mock。`.env.production` 默认禁用 Mock 并启用动态路由。请将生产环境配置文件仅视为默认模板；各部署环境的实际配置应由构建/部署环境注入。

## 文档索引

| 文档                                                          | 核心内容 / 事实来源                                  |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                                        | 项目架构规范、代码变更与质量门禁准则。               |
| [API 客户端架构](docs/api-client.md)                          | Orval、Axios、重试策略、身份认证与业务模块使用规范。 |
| [OpenAPI 契约编写指南](contracts/README.md)                   | 契约编写准则与代码生成工作流。                       |
| [依赖与 Node.js 策略](docs/dependency-policy.md)              | Node 24 运行基线、依赖升级流程与安全审计门禁。       |
| [可选 auth-refresh 集成](docs/optional-axios-auth-refresh.md) | 替代的 JWT 拦截器集成方案指南。                      |
| [变更日志](CHANGELOG.md)                                      | 版本变更、迁移与发布验证记录。                       |

## 项目主要目录与文件说明

| 路径                      | 说明                                                 |
| ------------------------- | ---------------------------------------------------- |
| `contracts/`              | Orval 代码生成所依据的 OpenAPI 契约源文件。          |
| `src/core/api/generated/` | 由 Git 追踪的 Orval 生成产物，受 `api:verify` 校验。 |
| `mock/`                   | 具有生成契约类型提示的本地 Vite 中间件。             |
| `scripts/`                | 跨平台仓库校验辅助脚本。                             |
| `docs/`                   | 架构设计、依赖管理与集成相关技术文档。               |
| `tests/unit/`             | Vitest 单元测试用例。                                |
| `tests/e2e/`              | Playwright 端到端测试用例。                          |
| `eslint.config.js`        | Vue 与 TypeScript 的 ESLint Flat Config 配置文件。   |
| `.husky/pre-commit`       | 每次 Git Commit 前自动运行 lint-staged。             |
| `AGENTS.md`               | 仓库特定的协作开发规范与规则。                       |

## 本机性能诊断

运行 `npm run performance` 检查诊断规则。该命令与 `npm test` 的前置检查需要 Python 3.11 或更高版本。启动、路由、接口重试及页面更新的采集与关闭方式见[性能诊断](docs/performance.md)。
