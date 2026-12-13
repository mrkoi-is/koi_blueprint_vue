<script setup lang="ts">
import { onMounted } from 'vue'
import {
  Row as ARow,
  Col as ACol,
  Card as ACard,
  Statistic as AStatistic,
  Space as ASpace
} from 'ant-design-vue'
import PageContainer from '@/shared/components/PageContainer.vue'
import StatusTag from '@/shared/components/StatusTag.vue'
import { traceGeneratedRequest } from '@/core/api/mutator'
import { useTracedApi } from '@/shared/composables/useApi'
import { authApi } from '@/modules/auth/api'

const {
  data: profile,
  loading,
  execute
} = useTracedApi(({ headers }) => traceGeneratedRequest(headers, authApi.me))

onMounted(() => execute())
</script>

<template>
  <PageContainer
    title="Dashboard"
    description="High-level glance at the system. Replace these widgets with real KPIs."
  >
    <template #extra>
      <StatusTag status="success" label="Healthy" />
    </template>

    <ARow :gutter="[16, 16]">
      <ACol :xs="24" :md="8">
        <ACard data-testid="kpi-users">
          <AStatistic title="Active users" :value="1234" :loading="loading" />
        </ACard>
      </ACol>
      <ACol :xs="24" :md="8">
        <ACard data-testid="kpi-requests">
          <AStatistic title="Requests / min" :value="92.4" :precision="1" :loading="loading" />
        </ACard>
      </ACol>
      <ACol :xs="24" :md="8">
        <ACard data-testid="kpi-errors">
          <AStatistic title="Errors (24h)" :value="3" :loading="loading" />
        </ACard>
      </ACol>
    </ARow>

    <ACard
      v-if="profile"
      class="dashboard__profile"
      title="Signed-in user"
      data-testid="profile-card"
    >
      <ASpace direction="vertical" size="small">
        <span><strong>Username:</strong> {{ profile.username }}</span>
        <span><strong>Roles:</strong> {{ profile.roles.join(', ') }}</span>
        <span><strong>User id:</strong> {{ profile.id }}</span>
      </ASpace>
    </ACard>
  </PageContainer>
</template>

<style scoped>
.dashboard__profile {
  margin-top: 16px;
}
</style>
