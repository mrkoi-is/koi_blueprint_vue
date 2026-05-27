<script setup lang="ts">
import { computed } from 'vue'
import { Tag as ATag } from 'ant-design-vue'

export type StatusKind = 'success' | 'processing' | 'warning' | 'error' | 'default'

interface Props {
  status?: StatusKind
  label?: string
}

const props = withDefaults(defineProps<Props>(), {
  status: 'default',
  label: ''
})

const color = computed(() => {
  switch (props.status) {
    case 'success':
      return 'success'
    case 'processing':
      return 'processing'
    case 'warning':
      return 'warning'
    case 'error':
      return 'error'
    default:
      return 'default'
  }
})
</script>

<template>
  <ATag :color="color" :data-testid="`status-tag-${status}`">
    <slot>{{ label }}</slot>
  </ATag>
</template>
