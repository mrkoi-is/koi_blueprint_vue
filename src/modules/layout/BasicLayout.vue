<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import {
  Layout as ALayout,
  LayoutHeader as ALayoutHeader,
  LayoutSider as ALayoutSider,
  LayoutContent as ALayoutContent,
  Dropdown as ADropdown,
  Avatar as AAvatar,
  Button as AButton,
  Breadcrumb as ABreadcrumb,
  BreadcrumbItem as ABreadcrumbItem,
  Menu as AMenu,
  MenuItem as AMenuItem
} from 'ant-design-vue'
import {
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
  LogoutOutlined,
  SettingOutlined
} from '@ant-design/icons-vue'
import { useAppStore } from '@/core/store'
import { useTabStore } from '@/core/store/tabs'
import { useAuthStore } from '@/modules/auth/store'
import SiderMenu from './components/SiderMenu.vue'
import TabBar from './components/TabBar.vue'
import SettingsDrawer from './components/SettingsDrawer.vue'
import SearchModal from './components/SearchModal.vue'

const appStore = useAppStore()
const tabStore = useTabStore()
const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()

const settingsRef = ref<InstanceType<typeof SettingsDrawer> | null>(null)

const collapsed = computed(() => appStore.siderCollapsed)
const username = computed(() => authStore.user?.displayName ?? authStore.user?.username ?? 'Guest')

/** 侧边栏菜单数据（从动态路由生成）。 */
const menuItems = computed(() => authStore.menuTree)

/** 当前选中的菜单键。 */
const selectedKeys = computed(() => {
  const name = route.name as string
  return name ? [name] : []
})

/** 面包屑数据（从当前路由的 matched 链生成）。 */
const breadcrumbs = computed(() =>
  route.matched
    .filter((r) => r.meta.title)
    .map((r) => ({
      title: r.meta.title as string,
      path: r.path
    }))
)

/** 路由变化时自动添加标签页。 */
watch(
  () => route.fullPath,
  () => {
    tabStore.addTab(route)
  },
  { immediate: true }
)

async function onLogout(): Promise<void> {
  const logout = authStore.logout(router)
  await router.replace({ name: 'login' })
  await logout
}

function openSettings(): void {
  settingsRef.value?.open()
}
</script>

<template>
  <ALayout class="basic-layout">
    <ALayoutSider
      :collapsed="collapsed"
      :trigger="null"
      collapsible
      theme="dark"
      class="basic-layout__sider"
      data-testid="layout-sider"
    >
      <div class="basic-layout__logo">
        <span v-if="!collapsed">Koi Blueprint</span>
        <span v-else>K</span>
      </div>
      <SiderMenu :items="menuItems" :selected-keys="selectedKeys" :collapsed="collapsed" />
    </ALayoutSider>

    <ALayout>
      <ALayoutHeader class="basic-layout__header">
        <div class="basic-layout__header-left">
          <AButton
            type="text"
            :icon="collapsed ? h(MenuUnfoldOutlined) : h(MenuFoldOutlined)"
            data-testid="sider-toggle"
            @click="appStore.toggleSider"
          />
          <ABreadcrumb class="basic-layout__breadcrumb" data-testid="breadcrumb">
            <ABreadcrumbItem v-for="item in breadcrumbs" :key="item.path">
              {{ item.title }}
            </ABreadcrumbItem>
          </ABreadcrumb>
        </div>
        <div class="basic-layout__header-right">
          <!-- 全局搜索按钮 -->
          <SearchModal />

          <!-- 设置抽屉 -->
          <AButton
            type="text"
            :icon="h(SettingOutlined)"
            data-testid="settings-button"
            @click="openSettings"
          />
          <SettingsDrawer ref="settingsRef" />

          <!-- 用户下拉 -->
          <ADropdown>
            <span class="basic-layout__user" data-testid="user-menu">
              <AAvatar size="small"
                ><template #icon><UserOutlined /></template
              ></AAvatar>
              <span class="basic-layout__user-name">{{ username }}</span>
            </span>
            <template #overlay>
              <AMenu>
                <AMenuItem key="logout" data-testid="user-logout" @click="onLogout">
                  <LogoutOutlined />
                  Sign out
                </AMenuItem>
              </AMenu>
            </template>
          </ADropdown>
        </div>
      </ALayoutHeader>

      <ALayoutContent class="basic-layout__content">
        <!-- 多页签导航 -->
        <TabBar />

        <!-- KeepAlive + 路由视图 -->
        <div class="basic-layout__page">
          <RouterView v-slot="{ Component, route: viewRoute }">
            <KeepAlive :include="tabStore.cachedViews">
              <Transition name="fade" mode="out-in">
                <component :is="Component" :key="viewRoute.fullPath" />
              </Transition>
            </KeepAlive>
          </RouterView>
        </div>
      </ALayoutContent>
    </ALayout>
  </ALayout>
</template>

<style scoped>
.basic-layout {
  min-height: 100dvh;
}

.basic-layout__sider {
  position: sticky;
  top: 0;
  height: 100dvh;
}

.basic-layout__logo {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 56px;
  color: #fff;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.basic-layout__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #fff;
  padding: 0 16px;
  height: 56px;
}

.basic-layout__header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.basic-layout__breadcrumb {
  margin-left: 4px;
}

.basic-layout__header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.basic-layout__user {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
}

.basic-layout__user:hover {
  background: rgba(0, 0, 0, 0.04);
}

.basic-layout__user-name {
  font-size: 14px;
}

.basic-layout__content {
  background: transparent;
  display: flex;
  flex-direction: column;
}

.basic-layout__page {
  flex: 1;
  padding: 0;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 120ms ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
