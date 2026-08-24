import { describe, expectTypeOf, it } from 'vitest'
import type { MenuContainerItem, MenuItem, MenuLeafItem } from '@/core/api/generated/client.schemas'

describe('generated menu schema', () => {
  it('keeps branch-specific fields precise in generated TypeScript types', () => {
    type LeafHasChildren = 'children' extends keyof MenuLeafItem ? true : false

    expectTypeOf<LeafHasChildren>().toEqualTypeOf<false>()
    expectTypeOf<MenuLeafItem>().toMatchTypeOf<{ component: string }>()
    expectTypeOf<MenuContainerItem>().toMatchTypeOf<{ children: MenuItem[] }>()
  })
})
