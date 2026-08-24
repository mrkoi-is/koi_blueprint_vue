<script setup lang="ts">
import {
  Row as ARow,
  Col as ACol,
  Card as ACard,
  Table as ATable,
  Button as AButton
} from 'ant-design-vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import PageContainer from '@/shared/components/PageContainer.vue'

/**
 * 占位视图 — 由脚手架提供，开发者应替换为实际的用户管理业务逻辑。
 */
const columns = [
  { title: 'Username', dataIndex: 'username', key: 'username' },
  { title: 'Display Name', dataIndex: 'displayName', key: 'displayName' },
  { title: 'Roles', dataIndex: 'roles', key: 'roles' },
  { title: 'Status', dataIndex: 'status', key: 'status' }
]

const mockData = [
  {
    key: '1',
    username: 'admin',
    displayName: 'Administrator',
    roles: 'SUPER_ADMIN',
    status: 'Active'
  },
  { key: '2', username: 'user', displayName: 'Normal User', roles: 'USER', status: 'Active' }
]
</script>

<template>
  <PageContainer
    title="User Management"
    description="Manage system users, roles, and permissions."
    data-testid="user-list-view"
  >
    <template #extra>
      <AButton type="primary" data-testid="user-add-btn">
        <template #icon><PlusOutlined /></template>
        Add User
      </AButton>
    </template>

    <ARow>
      <ACol :span="24">
        <ACard>
          <ATable
            :columns="columns"
            :data-source="mockData"
            :pagination="{ pageSize: 10 }"
            data-testid="user-table"
          />
        </ACard>
      </ACol>
    </ARow>
  </PageContainer>
</template>
