/* eslint-disable vue/one-component-per-file */
import { createApp, defineComponent, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SiderMenu from '@/modules/layout/components/SiderMenu.vue'

vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue')
  const Menu = defineComponent({
    setup(_, { slots }) {
      return () => h('nav', slots.default?.())
    }
  })
  const MenuItem = defineComponent({
    setup(_, { slots }) {
      return () => h('div', slots.default?.())
    }
  })
  const SubMenu = defineComponent({
    setup(_, { slots }) {
      return () => h('section', [slots.title?.(), slots.default?.()])
    }
  })
  return { Menu, MenuItem, SubMenu }
})

describe('SiderMenu', () => {
  let app: ReturnType<typeof createApp> | undefined
  let host: HTMLDivElement | undefined

  afterEach(() => {
    app?.unmount()
    host?.remove()
    app = undefined
    host = undefined
  })

  it('renders menu descendants recursively beyond the second level', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/platform/security/audit',
          name: 'audit',
          component: { render: () => null }
        }
      ]
    })
    const Root = defineComponent({
      setup() {
        return () =>
          h(SiderMenu, {
            collapsed: false,
            selectedKeys: ['audit'],
            items: [
              {
                key: 'platform',
                label: 'Platform',
                path: '/platform',
                children: [
                  {
                    key: 'security',
                    label: 'Security',
                    path: '/platform/security',
                    children: [
                      {
                        key: 'audit',
                        label: 'Audit Log',
                        path: '/platform/security/audit'
                      }
                    ]
                  }
                ]
              }
            ]
          })
      }
    })

    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp(Root)
    app.use(router)
    app.mount(host)
    await nextTick()

    expect(host.textContent).toContain('Platform')
    expect(host.textContent).toContain('Security')
    expect(host.textContent).toContain('Audit Log')
  })
})
