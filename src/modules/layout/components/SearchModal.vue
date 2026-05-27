<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  Modal as AModal,
  Input as AInput,
  List as AList,
  ListItem as AListItem
} from 'ant-design-vue'
import { SearchOutlined } from '@ant-design/icons-vue'
import { useGlobalSearch } from '@/shared/composables/useGlobalSearch'

/**
 * 全局搜索模态框。
 * 通过 Cmd+K / Ctrl+K 唤起，模糊搜索菜单项并导航。
 */
const {
  isOpen,
  searchQuery,
  results,
  selectedIndex,
  close,
  selectResult
} = useGlobalSearch()

const inputRef = ref<InstanceType<typeof AInput> | null>(null)

watch(isOpen, (val) => {
  if (val) {
    // 聚焦搜索输入框
    setTimeout(() => {
      ;(inputRef.value as any)?.focus?.()
    }, 100)
  }
})

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    selectedIndex.value = Math.min(selectedIndex.value + 1, results.value.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
  } else if (e.key === 'Enter' && results.value.length > 0) {
    e.preventDefault()
    selectResult(results.value[selectedIndex.value])
  }
}
</script>

<template>
  <AModal
    v-model:open="isOpen"
    :footer="null"
    :closable="false"
    centered
    width="480px"
    data-testid="global-search-modal"
    @cancel="close"
  >
    <AInput
      ref="inputRef"
      v-model:value="searchQuery"
      size="large"
      placeholder="搜索菜单..."
      data-testid="global-search-input"
      @keydown="onKeydown"
    >
      <template #prefix>
        <SearchOutlined />
      </template>
    </AInput>

    <AList
      v-if="results.length > 0"
      size="small"
      class="search-modal__results"
      data-testid="global-search-results"
    >
      <AListItem
        v-for="(item, index) in results"
        :key="item.key"
        :class="{ 'search-modal__result--active': index === selectedIndex }"
        class="search-modal__result"
        @click="selectResult(item)"
        @mouseenter="selectedIndex = index"
      >
        {{ item.label }}
        <template #extra>
          <span class="search-modal__path">{{ item.path }}</span>
        </template>
      </AListItem>
    </AList>

    <div v-else-if="searchQuery.trim()" class="search-modal__empty">
      未找到匹配的菜单项
    </div>
  </AModal>
</template>

<style scoped>
.search-modal__results {
  margin-top: 12px;
  max-height: 300px;
  overflow-y: auto;
}

.search-modal__result {
  cursor: pointer;
  border-radius: 6px;
}

.search-modal__result--active {
  background: rgba(22, 119, 255, 0.06);
}

.search-modal__path {
  font-size: 12px;
  color: #8c8c8c;
}

.search-modal__empty {
  text-align: center;
  padding: 24px 0;
  color: #8c8c8c;
}
</style>
