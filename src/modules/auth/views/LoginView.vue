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

// AntDV `<a-input>` v-model requires `string`; we use empty-string sentinels
// here (per AntDV form conventions). Domain models that need a true tri-state
// (cleared / never-set / set) should use `null` in their store/api types.
const formState = reactive<LoginForm>({
  username: '',
  password: ''
})

const rules = {
  username: [{ required: true, message: 'Please enter your username' }],
  password: [{ required: true, message: 'Please enter your password' }]
}

async function onSubmit(): Promise<void> {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    await auth.login(
      { username: formState.username, password: formState.password },
      router
    )
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect)
  } catch (err) {
    const text = err instanceof ApiError ? err.message : 'Login failed, please try again.'
    message.error(text)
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
