import { describe, expect, it } from 'vitest'
import { getVendorChunkName } from '../../vite.config'

describe('Vite vendor chunk classification', () => {
  it('classifies the dependency package instead of matching the absolute workspace path', () => {
    const workspace = '/workspace/koi_blueprint_vue'

    expect(getVendorChunkName(`${workspace}/src/main.ts`)).toBeUndefined()
    expect(getVendorChunkName(`${workspace}/node_modules/lodash-es/lodash.js`)).toBe('vendor')
    expect(
      getVendorChunkName(`${workspace}/node_modules/vue/dist/vue.runtime.esm-bundler.js`)
    ).toBe('vue')
    expect(
      getVendorChunkName(`${workspace}/node_modules/@vue/shared/dist/shared.esm-bundler.js`)
    ).toBe('vue')
    expect(getVendorChunkName(`${workspace}/node_modules/pinia/dist/pinia.mjs`)).toBe('vue')
    expect(getVendorChunkName(`${workspace}/node_modules/axios/index.js`)).toBe('utils')
    expect(getVendorChunkName(`${workspace}/node_modules/ant-design-vue/es/button/index.js`)).toBe(
      'antdv'
    )
  })
})
