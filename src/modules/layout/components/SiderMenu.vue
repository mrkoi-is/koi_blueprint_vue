<script setup lang="ts">
import { Menu as AMenu } from 'ant-design-vue'
import type { MenuItem } from '@/core/router/menu'
import SiderMenuItem from './SiderMenuItem.vue'

interface SiderMenuProps {
  /** 菜单数据 */
  items: MenuItem[]
  /** 当前选中的菜单键 */
  selectedKeys: string[]
  /** 是否折叠 */
  collapsed: boolean
}

defineProps<SiderMenuProps>()
</script>

<template>
  <AMenu theme="dark" mode="inline" :selected-keys="selectedKeys" data-testid="sider-menu">
    <SiderMenuItem v-for="item in items" :key="item.key" :item="item" />
  </AMenu>
</template>
