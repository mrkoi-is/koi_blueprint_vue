import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router'
import { setUnauthorizedNavigationHandler } from '@/core/api'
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
    path: '/503',
    name: 'authorization-unavailable',
    component: () => import('@/shared/components/ErrorPage.vue'),
    props: {
      status: '500',
      title: 'Navigation unavailable',
      subTitle: 'Your session is active, but permissions could not be loaded. Please try again.'
    },
    meta: {
      requiresAuth: true,
      skipAuthorizationBootstrap: true,
      layout: 'blank',
      title: 'Service unavailable'
    }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/shared/components/ErrorPage.vue'),
    props: { status: '404', title: 'Not found' },
    meta: { requiresAuth: true, layout: 'blank', title: '404' }
  }
]

/** 创建并初始化应用 Vue Router 实例。 */
export function createAppRouter(): Router {
  const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: staticRoutes,
    scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 }
  })
  setUnauthorizedNavigationHandler(() => {
    const current = router.currentRoute.value
    void router.replace({
      name: 'login',
      query: current.name === 'login' ? undefined : { redirect: current.fullPath }
    })
  })
  registerRouterGuards(router)
  return router
}
