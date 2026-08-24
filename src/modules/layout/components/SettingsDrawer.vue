<script setup lang="ts">
import { ref } from 'vue'
import {
  Drawer as ADrawer,
  Divider as ADivider,
  Switch as ASwitch,
  Select as ASelect,
  SelectOption as ASelectOption
} from 'ant-design-vue'
import { useAppStore, type LocaleCode } from '@/core/store/app'

const appStore = useAppStore()
const visible = ref(false)

function open(): void {
  visible.value = true
}

function onLocaleChange(value: unknown): void {
  if (value === 'zh-CN' || value === 'en-US') {
    appStore.setLocale(value satisfies LocaleCode)
  }
}

defineExpose({ open })
</script>

<template>
  <ADrawer
    v-model:open="visible"
    title="系统设置"
    placement="right"
    :width="300"
    data-testid="settings-drawer"
  >
    <ADivider orientation="left">主题模式</ADivider>
    <div class="settings-drawer__item">
      <span>暗色模式</span>
      <ASwitch
        :checked="appStore.colorMode === 'dark'"
        data-testid="settings-theme-switch"
        @change="appStore.toggleColorMode()"
      />
    </div>

    <ADivider orientation="left">语言</ADivider>
    <div class="settings-drawer__item">
      <span>界面语言</span>
      <ASelect
        :value="appStore.locale"
        style="width: 120px"
        data-testid="settings-locale-select"
        @change="onLocaleChange"
      >
        <ASelectOption value="zh-CN">简体中文</ASelectOption>
        <ASelectOption value="en-US">English</ASelectOption>
      </ASelect>
    </div>

    <ADivider orientation="left">布局</ADivider>
    <div class="settings-drawer__item">
      <span>侧边栏折叠</span>
      <ASwitch
        :checked="appStore.siderCollapsed"
        data-testid="settings-sider-switch"
        @change="appStore.toggleSider()"
      />
    </div>
  </ADrawer>
</template>

<style scoped>
.settings-drawer__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
}
</style>
