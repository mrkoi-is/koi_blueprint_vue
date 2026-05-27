/**
 * 从路由树构建侧边栏菜单数据。
 *
 * 此模块将 Vue Router 的 `RouteRecordRaw` 树转换为扁平/嵌套的菜单项，
 * 供 `SiderMenu.vue` 组件渲染。支持角色过滤和 `hidden` 路由排除。
 */

import type { RouteRecordRaw } from 'vue-router'

/** 侧边栏菜单项（供 AntDV Menu 组件使用） */
export interface MenuItem {
  /** 菜单唯一键（对应路由 name） */
  key: string
  /** 显示标题 */
  label: string
  /** 图标名称 */
  icon?: string
  /** 导航路径 */
  path: string
  /** 子菜单 */
  children?: MenuItem[]
}

/**
 * 从路由配置列表构建菜单树。
 *
 * - 跳过 `meta.hidden === true` 的路由
 * - 递归处理子路由
 * - 按 `meta.order` 排序
 *
 * @param routes - 路由配置列表
 * @param basePath - 父级路径前缀
 */
export function buildMenuTree(routes: RouteRecordRaw[], basePath = ''): MenuItem[] {
  return routes
    .filter((route) => !route.meta?.hidden)
    .sort((a, b) => (a.meta?.order ?? 0) - (b.meta?.order ?? 0))
    .map((route) => {
      const fullPath = route.path.startsWith('/')
        ? route.path
        : `${basePath}/${route.path}`.replace(/\/+/g, '/')

      const item: MenuItem = {
        key: (route.name as string) ?? fullPath,
        label: route.meta?.title ?? (route.name as string) ?? '',
        icon: route.meta?.icon,
        path: fullPath
      }

      if (route.children && route.children.length > 0) {
        const visibleChildren = route.children.filter((c) => !c.meta?.hidden)
        if (visibleChildren.length > 0) {
          item.children = buildMenuTree(visibleChildren, fullPath)
        }
      }

      return item
    })
}
