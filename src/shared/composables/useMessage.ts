import { App as AntApp } from 'ant-design-vue'

/**
 * Theme-aware Ant Design Vue message/notification/modal hooks.
 *
 * IMPORTANT (per AGENTS.md): the root `App.vue` must wrap content in
 * `<a-app>`. Without it these hooks fall back to the static API which loses
 * theme context. Always use this composable from within the app subtree.
 */
export function useMessage() {
  return AntApp.useApp()
}
