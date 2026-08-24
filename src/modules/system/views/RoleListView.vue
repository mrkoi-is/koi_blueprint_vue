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
 * 占位视图 — 由脚手架提供，开发者应替换为实际的角色管理业务逻辑。
 */
const columns = [
  { title: 'Role Name', dataIndex: 'name', key: 'name' },
  { title: 'Description', dataIndex: 'description', key: 'description' },
  { title: 'Permissions', dataIndex: 'permissions', key: 'permissions' }
]

const mockData = [
  { key: '1', name: 'SUPER_ADMIN', description: 'Full system access', permissions: 'All' },
  { key: '2', name: 'USER', description: 'Basic read access', permissions: 'Read' }
]
</script>

<template>
  <PageContainer
    title="Role Management"
    description="Configure roles and their associated permissions."
    data-testid="role-list-view"
  >
    <template #extra>
      <AButton type="primary" data-testid="role-add-btn">
        <template #icon><PlusOutlined /></template>
        Add Role
      </AButton>
    </template>

    <ARow>
      <ACol :span="24">
        <ACard>
          <ATable
            :columns="columns"
            :data-source="mockData"
            :pagination="{ pageSize: 10 }"
            data-testid="role-table"
          />
        </ACard>
      </ACol>
    </ARow>
  </PageContainer>
</template>
