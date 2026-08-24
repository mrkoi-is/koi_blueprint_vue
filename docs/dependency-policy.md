# 依赖与 Node.js 策略

本脚手架面向的是一个稳定可复现的运行时基线，而非无休止追新的“最新 Node”范围。依赖包版本以 `package.json` 与 `package-lock.json` 中的声明为准；本文档定义了该基线应当如何维护。

## 运行时基线

| 控制项                        | 设定值             | 用途与说明                                  |
| ----------------------------- | ------------------ | ------------------------------------------- |
| `.nvmrc`                      | `24.19.0`          | 本地开发与 CI 构建指定的具体 Node.js 版本。 |
| `package.json#engines.node`   | `>=24.11.0 <25`    | 供使用者参考的 Node.js 24 LTS 支持范围。    |
| `package.json#packageManager` | `npm@11.17.0`      | 用于生成并锁定 Lockfile 的 npm 版本。       |
| `package.json#allowScripts`   | 精确锁定的包版本   | 经过安全审查的依赖安装生命周期脚本白名单。  |
| `package-lock.json`           | lockfile version 3 | 精确锁定的完整依赖关系图。                  |

Node.js 24 LTS 是当前支持的主版本。在通过干净安装和全部质量门禁验证之前，请勿将引擎范围扩大到未来的 Node 大版本。构建镜像、CI 配置、本地 `.nvmrc`、`engines` 声明与开发文档必须保持同步。

本地使用基线环境：

```bash
nvm install
nvm use
node --version   # v24.19.0
npm --version    # 11.17.0
npm ci
```

在 CI 环境与干净验证时统一使用 `npm ci` 而非 `npm install`。它会严格检测 package.json 与 lockfile 的不一致，并且不会擅自重写依赖图。

## 当前兼容性状态

在针对 Node 24 迁移的依赖评审中建立了以下基线：

- 在 Node `24.19.0` 与 npm `11.17.0` 下执行干净的 `npm ci` 可顺利完成。
- 直接依赖项的 engine/peer 约束以及 lockfile 中声明了 Node 引擎的所有包均完全兼容 Node 24。
- 在审查节点，`npm audit` 未报告已提交依赖图中的任何已知安全漏洞。
- TypeScript 类型检查、ESLint 检查、单元测试、生产构建、API 生成漂移校验及 Playwright 测试在锁定的运行时下全部通过。
- 移除了未被使用且包含废弃传递性 glob 依赖链的 `@vue/test-utils`；除非组件挂载测试确有需求，否则不要恢复该依赖。

npm 11 会提示未被 `allowScripts` 覆盖的依赖生命周期脚本。当前白名单记录了本基线审查过的特定版本：

| 依赖包           | 允许其执行生命周期脚本的原因说明                               |
| ---------------- | -------------------------------------------------------------- |
| `core-js@3.49.0` | Ant Design Vue 传递依赖所需执行的兼容性 postinstall 脚本。     |
| `esbuild@0.28.2` | 校验/安装 Vite、Orval 和相关工具所需的底层平台原生二进制文件。 |
| `fsevents@2.3.2` | Playwright 传递依赖在 macOS 平台下的文件监听组件。             |
| `fsevents@2.3.3` | Vite 传递依赖在 macOS 平台下的文件监听组件。                   |

请保持白名单严格锁定在已审查的版本号上。在更新 lockfile 后，可使用 `npm approve-scripts --allow-scripts-pending --json` 查看待处理的脚本，核查源码和所有权，并在同一依赖评审中更新 `allowScripts`。切勿开启全局无条件批准。

这是仓库的基线标准，而非永久凭证。软件仓库的安全通告、间接传递依赖版本及引擎支持范围可能会发生变动；在每次依赖或 Node 变更后均应重新执行检查。

## 版本选型规则

1. 优先使用仓库所选大版本线下的最新稳定 Patch 或 Minor 版本。
2. 将每一次 Major（主版本）升级视为独立的兼容性变更。在修改 lockfile 之前，必须阅读官方迁移指南并核验 peer dependencies。
3. 保持运行时类型声明与实际运行时代码版本一致。在项目运行 Node 24 期间，`@types/node` 应保持在 24 大版本，即使 npm 仓库已有更新的大版本。
4. 仅在相关工具链的 peer 范围有强制要求时才一并升级；否则应尽量保持改动精简，以便定位回归问题。
5. 严禁使用 `--force` 或 `--legacy-peer-deps` 来绕过引擎警告。必须妥善解决或暂缓引入不兼容的包。
6. 必须将 `package.json` 与 `package-lock.json` 一并提交。

在 2026-08-22 基线中，像 TypeScript、Pinia、jsdom、lint-staged 或 Node 类型声明等包的新主版本，并未单纯为了追求最高版本号而盲目升级。Node 24 兼容性、框架生态兼容性、迁移成本与测试验证证据优先于“最新版本”追求。

## 可选依赖说明

- `axios-retry`：作为默认运行时的一部分引入，因为重试语义由脚手架统一强制管理并具备完整测试。
- `axios-auth-refresh`：**未安装**。它是面向传统 JWT 项目的可选替代方案；请参阅 [`optional-axios-auth-refresh.md`](optional-axios-auth-refresh.md)。
- `@tanstack/vue-query`：**未安装**。生成的客户端为命令式 Axios；查询缓存需要独立的架构决策支持。
- 请勿重新引入 `vite-plugin-mock`；本项目采用了自带契约类型提示的自研 Vite 中间件，无额外 Mock 运行时依赖。

## 依赖升级工作流

在锁定的 Node 版本下执行依赖升级操作，并仔细审查声明变更与解析变更：

```bash
nvm use
npm outdated
npm install <package>@<reviewed-version>
npm ls --all
npm audit
npm approve-scripts --allow-scripts-pending --json
git diff -- package.json package-lock.json
```

随后执行完整的依赖/运行时验证门禁：

其中 `api:verify` 与 `package:verify` 需要完整候选已进入 Git 索引；共享脏工作区可改用隔离的全追踪候选副本，不能允许未追踪文件进入 npm 清单。

```bash
npm run api:verify
npm run package:verify
npm run format:check
npm run type-check
npm run lint
npm run test
npm run test:coverage
npm run build
npm run test:e2e
```

最后，在干净的依赖树环境下进行验证。删除 `node_modules` 属于破坏性操作，建议在隔离环境中进行；CI 环境中的 `npm ci` 会自动提供干净安装的验证依据。

## Node 主版本迁移清单

在计划升级所支持的 Node 主版本之前：

- 确认目标版本为适合生产环境的 LTS 长期支持版本。
- 检查所有直接依赖的 `engines.node`，并排查 lockfile 中的引擎冲突。
- 检查目标平台上的原生/二进制依赖项及浏览器测试工具链。
- 在单个可审查的变更中，同步更新 `.nvmrc`、`package.json#engines`、`packageManager`（如需）、CI/构建镜像与相关文档。
- 仅使用指定的 npm 版本重新生成 lockfile。
- 完整执行干净安装、安全审计、生成的 API 漂移校验、静态代码检查、单元测试、生产构建及端到端测试。
- 如实汇报实际执行的测试结果；切勿将简单的引擎范围比对视同真实的运行时验证。
