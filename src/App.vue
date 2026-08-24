<script setup lang="ts">
import { computed } from 'vue'
import { ConfigProvider as AConfigProvider, App as AApp } from 'ant-design-vue'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import enUS from 'ant-design-vue/es/locale/en_US'
import { useAppStore } from '@/core/store'
import { buildThemeConfig } from '@/core/styles'
import ApiNotifierBridge from '@/shared/components/ApiNotifierBridge.vue'

const appStore = useAppStore()

const themeConfig = computed(() => buildThemeConfig(appStore.colorMode))
const localePack = computed(() => (appStore.locale === 'en-US' ? enUS : zhCN))
</script>

<template>
  <AConfigProvider :theme="themeConfig" :locale="localePack">
    <AApp class="app-root">
      <ApiNotifierBridge />
      <RouterView />
    </AApp>
  </AConfigProvider>
</template>

<style>
.app-root {
  width: 100%;
  min-height: 100dvh;
}
</style>
