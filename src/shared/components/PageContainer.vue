<script setup lang="ts">
interface Props {
  title?: string
  description?: string
}

defineProps<Props>()
defineSlots<{
  default(): unknown
  extra(): unknown
  footer(): unknown
}>()
</script>

<template>
  <section class="page-container" data-testid="page-container">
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
