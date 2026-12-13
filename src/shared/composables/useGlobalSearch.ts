/**
 * 全局搜索组合式函数。
 *
 * 注册 Cmd+K (Mac) / Ctrl+K (Windows) 快捷键，
 * 提供模态框状态和搜索功能。
 */
import { observations } from '@/core/observations'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/modules/auth/store'
import type { MenuItem } from '@/core/router/menu'

export function useGlobalSearch() {
  const router = useRouter()
  const authStore = useAuthStore()
  const isOpen = ref(false)
  const searchQuery = ref('')
  const selectedIndex = ref(0)

  /** 扁平化菜单树为可搜索列表。 */
  function flattenMenus(items: MenuItem[]): MenuItem[] {
    const result: MenuItem[] = []
    for (const item of items) {
      if (item.children) {
        result.push(...flattenMenus(item.children))
      } else {
        result.push(item)
      }
    }
    return result
  }

  /** 模糊匹配的搜索结果。 */
  const results = computed<MenuItem[]>(() => {
    if (!searchQuery.value.trim()) return []
    const work = observations.begin('search.derive')
    try {
      const query = searchQuery.value.toLowerCase()
      const found = flattenMenus(authStore.menuTree).filter(
        (item) =>
          item.label.toLowerCase().includes(query) || item.path.toLowerCase().includes(query)
      )
      work.finish()
      return found
    } catch (error) {
      work.finish('failed')
      throw error
    }
  })

  function open(): void {
    isOpen.value = true
    searchQuery.value = ''
    selectedIndex.value = 0
  }

  function close(): void {
    isOpen.value = false
  }

  function selectResult(item: MenuItem): void {
    close()
    void router.push(item.path)
  }

  function onKeyDown(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault()
      if (isOpen.value) {
        close()
      } else {
        open()
      }
    }
  }

  onMounted(() => {
    document.addEventListener('keydown', onKeyDown)
  })

  onUnmounted(() => {
    document.removeEventListener('keydown', onKeyDown)
  })

  return {
    isOpen,
    searchQuery,
    results,
    selectedIndex,
    open,
    close,
    selectResult
  }
}
