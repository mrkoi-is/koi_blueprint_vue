<script setup lang="ts">
import type { Component } from 'vue'
import { RouterLink } from 'vue-router'
import { MenuItem as AMenuItem, SubMenu as ASubMenu } from 'ant-design-vue'
import {
  AppstoreOutlined,
  BarChartOutlined,
  BellOutlined,
  CloudOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  FolderOutlined,
  GlobalOutlined,
  LockOutlined,
  MailOutlined,
  PictureOutlined,
  ProfileOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShopOutlined,
  TableOutlined,
  TeamOutlined,
  ToolOutlined
} from '@ant-design/icons-vue'
import type { MenuItem } from '@/core/router/menu'

defineProps<{ item: MenuItem }>()
defineOptions({ name: 'SiderMenuItem' })

/** 图标名称到组件的集中映射。 */
const iconMap: Record<string, Component> = {
  AppstoreOutlined,
  BarChartOutlined,
  BellOutlined,
  CloudOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  FolderOutlined,
  GlobalOutlined,
  LockOutlined,
  MailOutlined,
  PictureOutlined,
  ProfileOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShopOutlined,
  TableOutlined,
  TeamOutlined,
  ToolOutlined
}

function resolveIcon(iconName?: string): Component | undefined {
  return iconName ? iconMap[iconName] : undefined
}
</script>

<template>
  <ASubMenu v-if="item.children?.length" :key="item.key">
    <template #title>
      <component :is="resolveIcon(item.icon)" v-if="resolveIcon(item.icon)" />
      <span>{{ item.label }}</span>
    </template>
    <SiderMenuItem v-for="child in item.children" :key="child.key" :item="child" />
  </ASubMenu>

  <AMenuItem v-else :key="item.key">
    <component :is="resolveIcon(item.icon)" v-if="resolveIcon(item.icon)" />
    <RouterLink :to="item.path">{{ item.label }}</RouterLink>
  </AMenuItem>
</template>
