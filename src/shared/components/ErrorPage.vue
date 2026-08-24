<script setup lang="ts">
import { Result as AResult, Button as AButton } from 'ant-design-vue'
import { useRouter } from 'vue-router'

/** 异常状态提示页面组件（403 / 404 / 500）。 */
interface Props {
  /** 异常状态码 */
  status?: '403' | '404' | '500'
  /** 异常大标题 */
  title?: string
  /** 异常详细说明文本 */
  subTitle?: string
}

withDefaults(defineProps<Props>(), {
  status: '404',
  title: 'Page not found',
  subTitle: 'The page you tried to open does not exist or you have no access to it.'
})

const router = useRouter()
</script>

<template>
  <AResult :status="status" :title="title" :sub-title="subTitle" data-testid="error-page">
    <template #extra>
      <AButton type="primary" @click="router.replace('/')">Back to home</AButton>
    </template>
  </AResult>
</template>
