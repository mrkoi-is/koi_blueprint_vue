<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  Tabs as ATabs,
  TabPane as ATabPane,
  Dropdown as ADropdown,
  Menu as AMenu,
  MenuItem as AMenuItem
} from 'ant-design-vue'
import { useTabStore } from '@/core/store/tabs'

/**
 * 多页签导航栏组件。
 *
 * 使用 AntDV Tabs 组件实现可编辑卡片式标签页，
 * 支持关闭、右键菜单（关闭当前/其他/右侧/全部）。
 */
const tabStore = useTabStore()
const router = useRouter()

const activeKey = computed(() => tabStore.activeKey)

function onTabChange(key: string | number): void {
  const tab = tabStore.tabs.find((t) => t.key === String(key))
  if (tab) void router.push(tab.key)
}

function onTabEdit(
  key: MouseEvent | KeyboardEvent | string | number,
  action: 'add' | 'remove' | string
): void {
  if (action === 'remove' && typeof key === 'string') {
    const target = tabStore.removeTab(key)
    if (target) void router.push(target)
  }
}

function onCloseOthers(): void {
  tabStore.removeOtherTabs(activeKey.value)
}

function onCloseRight(): void {
  tabStore.removeTabsToRight(activeKey.value)
}

function onCloseAll(): void {
  const target = tabStore.removeAllTabs()
  if (target) void router.push(target)
}
</script>

<template>
  <div class="tab-bar" data-testid="tab-bar">
    <ATabs
      :active-key="activeKey"
      type="editable-card"
      size="small"
      hide-add
      @change="onTabChange"
      @edit="onTabEdit"
    >
      <ATabPane v-for="tab in tabStore.tabs" :key="tab.key" :closable="tab.closable">
        <template #tab>
          <ADropdown :trigger="['contextmenu']">
            <span :data-testid="`tab-item-${tab.name}`">{{ tab.title }}</span>
            <template #overlay>
              <AMenu>
                <AMenuItem
                  key="close-current"
                  :disabled="!tab.closable"
                  data-testid="tab-close-current"
                  @click="
                    () => {
                      const t = tabStore.removeTab(tab.key)
                      if (t) void router.push(t)
                    }
                  "
                >
                  关闭当前
                </AMenuItem>
                <AMenuItem key="close-others" data-testid="tab-close-others" @click="onCloseOthers">
                  关闭其他
                </AMenuItem>
                <AMenuItem key="close-right" data-testid="tab-close-right" @click="onCloseRight">
                  关闭右侧
                </AMenuItem>
                <AMenuItem key="close-all" data-testid="tab-close-all" @click="onCloseAll">
                  关闭全部
                </AMenuItem>
              </AMenu>
            </template>
          </ADropdown>
        </template>
      </ATabPane>
    </ATabs>
  </div>
</template>

<style scoped>
.tab-bar {
  padding: 4px 16px 0;
  background: #fff;
  border-bottom: 1px solid #f0f0f0;
}

.tab-bar :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}
</style>
