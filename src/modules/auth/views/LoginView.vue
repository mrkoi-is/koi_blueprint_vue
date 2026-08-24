<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputPassword as AInputPassword,
  Button as AButton,
  Card as ACard,
  type FormInstance
} from 'ant-design-vue'
import { UserOutlined, LockOutlined } from '@ant-design/icons-vue'
import { ApiError } from '@/core/api'
import { useMessage } from '@/shared/composables/useMessage'
import { useAuthStore } from '../store'

interface LoginForm {
  username: string
  password: string
}

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const { message } = useMessage()

const formRef = ref<FormInstance | null>(null)
const submitting = ref(false)

// Ant Design Vue 的 `<a-input>` v-model 要求使用 `string` 类型；遵循表单规范，
// 此处表单默认值初始化为 `''`。仅在领域模型确有三态需求（已清除/未设置/已设置）时才使用 `null`。
const formState = reactive<LoginForm>({
  username: '',
  password: ''
})

const rules = {
  username: [{ required: true, message: 'Please enter your username' }],
  password: [{ required: true, message: 'Please enter your password' }]
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return

  submitting.value = true
  try {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return

    let accepted = false
    try {
      accepted = await auth.login(
        { username: formState.username, password: formState.password },
        router
      )
    } catch (err) {
      const text = err instanceof ApiError ? err.message : 'Login failed, please try again.'
      message.error(text)
      return
    }
    if (!accepted) return

    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    try {
      await router.replace(redirect)
    } catch {
      message.error('Signed in, but navigation failed. Please reload or try again.')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="login-page" data-testid="login-view">
    <ACard class="login-page__card" :bordered="false">
      <h1 class="login-page__title">Sign in</h1>
      <p class="login-page__subtitle">Use your account to continue.</p>

      <AForm
        ref="formRef"
        :model="formState"
        :rules="rules"
        layout="vertical"
        @keyup.enter="onSubmit"
      >
        <AFormItem name="username" label="Username">
          <AInput
            v-model:value="formState.username"
            data-testid="login-username"
            placeholder="admin"
            allow-clear
          >
            <template #prefix><UserOutlined /></template>
          </AInput>
        </AFormItem>

        <AFormItem name="password" label="Password">
          <AInputPassword
            v-model:value="formState.password"
            data-testid="login-password"
            placeholder="••••••••"
          >
            <template #prefix><LockOutlined /></template>
          </AInputPassword>
        </AFormItem>

        <AButton
          type="primary"
          block
          :loading="submitting"
          data-testid="login-submit"
          @click="onSubmit"
        >
          Sign in
        </AButton>
      </AForm>
    </ACard>
  </div>
</template>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100dvh;
  background: linear-gradient(135deg, #f0f5ff 0%, #e6f4ff 100%);
}

.login-page__card {
  width: 360px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
}

.login-page__title {
  margin: 0 0 4px;
  font-size: 22px;
  font-weight: 600;
}

.login-page__subtitle {
  margin: 0 0 20px;
  color: rgba(0, 0, 0, 0.55);
}
</style>
