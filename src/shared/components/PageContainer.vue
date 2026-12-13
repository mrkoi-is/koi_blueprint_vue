<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { observations } from '@/core/observations'
/** 统一页面容器组件，提供标准化的页头标题、操作扩展区与主内容卡片包裹。 */
interface Props {
  /** 页面主标题 */
  title?: string
  /** 页面副标题/说明文本 */
  description?: string
}

defineProps<Props>()
defineSlots<{
  default(): unknown
  extra(): unknown
  footer(): unknown
}>()
const page = ref<HTMLElement>()
const view = observations.begin('page.inViewport')
let observer: IntersectionObserver | undefined
function stop() {
  observer?.disconnect()
  observer = undefined
}
onMounted(() => {
  if (!page.value || typeof IntersectionObserver === 'undefined') {
    observations.observe('unsupported.intersection', 0)
    view.finish('cancelled')
    return
  }
  try {
    observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      view.finish(document.visibilityState === 'hidden' ? 'cancelled' : 'ok')
      stop()
    })
    observer.observe(page.value)
  } catch {
    stop()
    view.finish('failed')
  }
})
onUnmounted(() => {
  stop()
  view.finish('cancelled')
})
</script>

<template>
  <section ref="page" class="page-container" data-testid="page-container">
    <header v-if="title || $slots.extra" class="page-container__header">
      <div class="page-container__title-block">
        <h1 v-if="title" class="page-container__title">{{ title }}</h1>
        <p v-if="description" class="page-container__description">{{ description }}</p>
      </div>
      <div v-if="$slots.extra" class="page-container__extra">
        <slot name="extra" />
      </div>
    </header>

    <div class="page-container__body">
      <slot />
    </div>

    <footer v-if="$slots.footer" class="page-container__footer">
      <slot name="footer" />
    </footer>
  </section>
</template>

<style scoped>
.page-container {
  padding: 16px 24px 24px;
}

.page-container__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.page-container__title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: inherit;
}

.page-container__description {
  margin: 4px 0 0;
  font-size: 14px;
  color: rgba(0, 0, 0, 0.55);
}

.page-container__body {
  background: var(--ant-color-bg-container, #fff);
  border-radius: 8px;
  padding: 16px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.page-container__footer {
  margin-top: 16px;
}
</style>
