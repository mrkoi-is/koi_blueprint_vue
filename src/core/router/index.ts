import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router'
import './types'
import { registerRouterGuards } from './guards'
import { authRoutes } from '@/modules/auth/router'

const BasicLayout = () => import('@/modules/layout/BasicLayout.vue')

/**
 * 静态路由 — 不需要登录即可访问，或系统级页面。
 * 动态路由在登录后通过 `addDynamicRoutes()` 注入到 `layout-root` 下。
 */
const staticRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'layout-root',
    component: BasicLayout,
    redirect: { name: 'dyn:dashboard' },
    meta: { layout: 'basic' },
    children: [
      // 动态路由将注入到此处
    ]
  },
  ...authRoutes,
  {
    path: '/403',
    name: 'forbidden',
    component: () => import('@/shared/components/ErrorPage.vue'),
    props: { status: '403', title: 'Forbidden' },
    meta: { requiresAuth: false, layout: 'blank', title: '403' }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/shared/components/ErrorPage.vue'),
    props: { status: '404', title: 'Not found' },
    meta: { requiresAuth: false, layout: 'blank', title: '404' }
  }
]

export function createAppRouter(): Router {
  const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: staticRoutes,
    scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 }
  })
  registerRouterGuards(router)
  return router
}
