import { defineConfig } from 'orval'

export default defineConfig({
  blueprintApi: {
    input: {
      target: 'contracts/openapi.yaml'
    },
    output: {
      target: 'src/core/api/generated/client.ts',
      client: 'axios',
      mode: 'tags-split',
      clean: true,
      override: {
        mutator: {
          path: 'src/core/api/mutator.ts',
          name: 'generatedRequest'
        },
        operations: {
          authLogin: {
            mutator: {
              path: 'src/core/api/mutator.ts',
              name: 'publicAuthGeneratedRequest'
            }
          },
          authRefresh: {
            mutator: {
              path: 'src/core/api/mutator.ts',
              name: 'publicAuthGeneratedRequest'
            }
          },
          authLogout: {
            mutator: {
              path: 'src/core/api/mutator.ts',
              name: 'logoutGeneratedRequest'
            }
          }
        },
        useNamedParameters: true
      }
    }
  }
})
