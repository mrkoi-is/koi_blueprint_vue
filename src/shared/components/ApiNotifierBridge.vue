<script setup lang="ts">
import { useApiNotifier } from '@/shared/composables/useApiNotifier'

// 此组件必须挂载在 <AApp> 容器内部，以确保 useMessage() 能够接收到真实的
// Ant Design Vue 上下文环境，而非其空降级对象。
useApiNotifier()
</script>

<template>
  <span aria-hidden="true" />
</template>
