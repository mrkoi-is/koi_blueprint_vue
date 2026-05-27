<script setup lang="ts">
import { h, type Component } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Menu as AMenu,
  MenuItem as AMenuItem,
  SubMenu as ASubMenu
} from 'ant-design-vue'
import {
  DashboardOutlined,
  SettingOutlined,
  TeamOutlined,
  SafetyCertificateOutlined,
  FileTextOutlined,
  AppstoreOutlined,
  BarChartOutlined,
  ToolOutlined,
  BellOutlined,
  CloudOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  FolderOutlined,
  GlobalOutlined,
  LockOutlined,
  MailOutlined,
  PictureOutlined,
  ProfileOutlined,
  ShopOutlined,
  TableOutlined
} from '@ant-design/icons-vue'
import type { MenuItem } from '@/core/router/menu'

interface SiderMenuProps {
  /** 菜单数据 */
  items: MenuItem[]
  /** 当前选中的菜单键 */
  selectedKeys: string[]
  /** 是否折叠 */
  collapsed: boolean
}

defineProps<SiderMenuProps>()

/**
 * 图标名称 → 组件映射。
 * 覆盖管理后台最常用的 20+ 图标，可按需扩展。
 */
const iconMap: Record<string, Component> = {
  DashboardOutlined,
  SettingOutlined,
  TeamOutlined,
  SafetyCertificateOutlined,
  FileTextOutlined,
  AppstoreOutlined,
  BarChartOutlined,
  ToolOutlined,
  BellOutlined,
  CloudOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  FolderOutlined,
  GlobalOutlined,
  LockOutlined,
  MailOutlined,
  PictureOutlined,
  ProfileOutlined,
  ShopOutlined,
  TableOutlined
}

function renderIcon(iconName?: string) {
  if (!iconName) return undefined
  const icon = iconMap[iconName]
  return icon ? () => h(icon) : undefined
}
</script>

<template>
  <AMenu
    theme="dark"
    mode="inline"
    :selected-keys="selectedKeys"
    data-testid="sider-menu"
  >
    <template v-for="item in items" :key="item.key">
      <!-- 有子菜单：渲染 SubMenu -->
      <ASubMenu
        v-if="item.children && item.children.length > 0"
        :key="item.key"
      >
        <template #title>
          <component :is="renderIcon(item.icon)?.()" v-if="item.icon" />
          <span>{{ item.label }}</span>
        </template>
        <AMenuItem v-for="child in item.children" :key="child.key">
          <component :is="renderIcon(child.icon)?.()" v-if="child.icon" />
          <RouterLink :to="child.path">{{ child.label }}</RouterLink>
        </AMenuItem>
      </ASubMenu>

      <!-- 无子菜单：渲染 MenuItem -->
      <AMenuItem v-else :key="item.key">
        <component :is="renderIcon(item.icon)?.()" v-if="item.icon" />
        <RouterLink :to="item.path">{{ item.label }}</RouterLink>
      </AMenuItem>
    </template>
  </AMenu>
</template>
