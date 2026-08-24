import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import Components from 'unplugin-vue-components/vite'
import { AntDesignVueResolver } from 'unplugin-vue-components/resolvers'
import AutoImport from 'unplugin-auto-import/vite'
import { createMockApiPlugin } from './mock/index.ts'

/** 按 node_modules 中的真实包名划分 vendor chunk，避免绝对工作区路径误命中。 */
export function getVendorChunkName(id: string): string | undefined {
  const normalizedId = id.replaceAll('\\', '/')
  const marker = '/node_modules/'
  const markerIndex = normalizedId.lastIndexOf(marker)
  if (markerIndex < 0) return undefined

  const [firstSegment, secondSegment] = normalizedId.slice(markerIndex + marker.length).split('/')
  if (!firstSegment) return 'vendor'
  const packageName = firstSegment.startsWith('@')
    ? `${firstSegment}/${secondSegment ?? ''}`
    : firstSegment

  if (packageName === 'ant-design-vue' || packageName === '@ant-design/icons-vue') return 'antdv'
  if (
    packageName === 'vue' ||
    packageName === 'vue-router' ||
    packageName === 'vue-i18n' ||
    packageName === 'pinia' ||
    packageName.startsWith('@vue/')
  ) {
    return 'vue'
  }
  if (packageName === 'axios' || packageName === 'axios-retry' || packageName === 'dayjs') {
    return 'utils'
  }
  return 'vendor'
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const useMock = env.VITE_USE_MOCK !== 'false'
  const apiTarget = env.VITE_API_BASE_URL?.startsWith('http')
    ? env.VITE_API_BASE_URL
    : 'http://localhost:8080'

  return {
    plugins: [
      vue(),
      AutoImport({
        imports: ['vue', 'vue-router', 'pinia'],
        dts: 'src/auto-imports.d.ts',
        dirs: ['src/shared/composables'],
        vueTemplate: true,
        eslintrc: { enabled: false }
      }),
      Components({
        resolvers: [
          AntDesignVueResolver({
            // CSS-in-JS handles styles in AntDV 4; resolver imports components only.
            importStyle: false
          })
        ],
        dts: 'src/components.d.ts',
        dirs: ['src/shared/components']
      }),
      createMockApiPlugin(command === 'serve' && useMock)
    ],

    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },

    server: {
      port: 5173,
      strictPort: false,
      open: false,
      proxy: useMock
        ? undefined
        : {
            '/api': {
              target: apiTarget,
              changeOrigin: true
            }
          }
    },

    preview: {
      port: 4173,
      strictPort: false
    },

    build: {
      target: 'es2022',
      sourcemap: mode !== 'production',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1200,
      reportCompressedSize: false,
      rollupOptions: {
        output: {
          manualChunks: getVendorChunkName
        }
      }
    },

    optimizeDeps: {
      include: [
        'vue',
        'vue-router',
        'pinia',
        'axios',
        'dayjs',
        'ant-design-vue',
        '@ant-design/icons-vue'
      ]
    }
  }
})
