# Koi Blueprint Vue

An enterprise-ready Vue 3 starter built around Domain-Driven Design (DDD). Provides a robust foundation for mid-to-large scale backend management systems.

## ✨ Enterprise Features

- **Domain-Driven Design (DDD)**: Clean architecture separating `core`, `shared`, and `modules`.
- **Advanced HTTP Client**: Centralized Axios with automatic, deduplicated silent token refresh (`tryRefreshToken`) and global error handling.
- **Dynamic & Static Routing**: Support for both backend-driven dynamic menus and frontend static routes (`VITE_ROUTE_MODE`).
- **Multi-Tab Management**: Built-in KeepAlive page caching with an advanced tab bar (context menus for closing current/others/right).
- **Fine-grained Permissions**: Button-level access control via global `v-permission` directive.
- **Global Search (Cmd+K)**: Spotlight-like fuzzy search modal for instant menu navigation.
- **Internationalization (i18n)**: Vue-i18n integrated with `zh-CN` and `en-US` templates.
- **Zero-Defect Codebase**: 100% strict TypeScript coverage and fully passing Unit & E2E testing setups.

## Stack

| Layer            | Choice                                           |
| ---------------- | ------------------------------------------------ |
| Framework        | Vue 3 (Composition API, `<script setup lang="ts">`) |
| Build tool       | Vite 8                                            |
| Language         | TypeScript (strict)                               |
| State            | Pinia                                             |
| UI library       | Ant Design Vue 4 (theme tokens, hook APIs)        |
| HTTP             | Axios via centralized client in `src/core/api`    |
| Routing          | vue-router 5 with route-meta-driven guards        |
| Mocking          | `vite-plugin-mock` (toggle with `VITE_USE_MOCK`)  |
| Tests            | Vitest (unit) + Playwright (e2e)                  |
| Code quality     | ESLint (flat config) · Prettier · Husky · lint-staged |

## Quick start

```bash
cp .env.example .env.local      # tweak local env if needed
npm install
npm run dev                     # http://localhost:5173 (admin / admin in mock mode)
```

Production build:

```bash
npm run build
npm run preview
```

## Scripts

| Script              | Purpose                                                |
| ------------------- | ------------------------------------------------------ |
| `npm run dev`       | Start the Vite dev server (with mock API by default).  |
| `npm run build`     | Type-check then build a production bundle.             |
| `npm run preview`   | Preview the production bundle locally.                 |
| `npm run type-check`| Run `vue-tsc --noEmit`.                                |
| `npm run lint`      | Run ESLint over the workspace.                         |
| `npm run lint:fix`  | Run ESLint and auto-fix issues.                        |
| `npm run format`    | Format the codebase with Prettier.                     |
| `npm run test`      | Run Vitest once.                                       |
| `npm run test:watch`| Vitest in watch mode.                                  |
| `npm run test:e2e`  | Run Playwright e2e tests (builds & previews first).    |

## Architecture (DDD)

```
src/
├─ core/                Application shell (cross-cutting infrastructure)
│  ├─ api/              Centralized Axios client + ApiResponse<T> envelope
│  ├─ router/           Vue Router, guards, RouteMeta typings
│  ├─ store/            Global app store (Pinia)
│  └─ styles/           Reset + AntDV theme tokens
├─ shared/              Reusable, domain-agnostic building blocks
│  ├─ components/       e.g. PageContainer, StatusTag, ErrorPage
│  ├─ composables/      e.g. useMessage, useApi
│  └─ utils/            e.g. storage, format
├─ modules/             Business domains. Self-contained per module.
│  ├─ auth/             api · store · views · router
│  ├─ dashboard/        api · store · views · router
│  └─ layout/           Application shell (sider + header)
├─ App.vue              <a-config-provider> + <a-app> wrapper
└─ main.ts              Bootstraps Pinia, Router, AntDV
```

### Rules of engagement (see `AGENTS.md` for the full list)

- All API calls go through `@/core/api` (`http.get/post/...` or `request<T>`).
- Domain code lives inside its module — no global `src/views`, `src/api`.
- Style overrides go through AntDV theme tokens in `src/core/styles/tokens.ts`.
- Forms use `<a-form>` rules; reactive state uses `string` for text inputs and `null` for true tri-state fields.
- E2E selectors use `data-testid` rather than `.ant-*` classes.

## Environment variables

| Variable             | Purpose                                                                 |
| -------------------- | ----------------------------------------------------------------------- |
| `VITE_APP_TITLE`     | Document `<title>` and shell branding.                                  |
| `VITE_API_BASE_URL`  | Base URL for the Axios client. Use `/api` to ride the dev-server proxy. |
| `VITE_USE_MOCK`      | `"true"` (default) enables `vite-plugin-mock` for `npm run dev`.        |

## Project tree at a glance

| Path                   | Notes                                                  |
| ---------------------- | ------------------------------------------------------ |
| `mock/`                | Mock API definitions consumed by `vite-plugin-mock`.   |
| `tests/unit/`          | Vitest unit specs (`*.spec.ts`).                       |
| `tests/e2e/`           | Playwright e2e specs.                                  |
| `eslint.config.js`     | Flat-config ESLint (Vue 3 + TypeScript + Prettier).    |
| `.husky/pre-commit`    | Runs `lint-staged` before each commit.                 |
| `AGENTS.md`            | Operating rules for AI coding agents.                  |
| `.codex/skills/`       | Project-scoped skills used by AI tooling.              |
