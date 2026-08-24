import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const verifierPath = resolve(process.cwd(), 'scripts/verify-api-generated.mjs')
const temporaryRepositories: string[] = []

function createRepository(): string {
  const directory = mkdtempSync(resolve(tmpdir(), 'koi-api-verifier-'))
  temporaryRepositories.push(directory)
  mkdirSync(resolve(directory, 'contracts'), { recursive: true })
  mkdirSync(resolve(directory, 'src/core/api/generated'), { recursive: true })
  writeFileSync(resolve(directory, 'contracts/openapi.yaml'), 'openapi: 3.0.3\n')
  writeFileSync(resolve(directory, 'orval.config.ts'), 'export default {}\n')
  writeFileSync(resolve(directory, 'package.json'), '{"scripts":{}}\n')
  writeFileSync(resolve(directory, 'package-lock.json'), '{"lockfileVersion":3}\n')
  writeFileSync(resolve(directory, '.prettierrc.json'), '{}\n')
  writeFileSync(resolve(directory, '.prettierignore'), 'node_modules\n')
  writeFileSync(resolve(directory, 'src/core/api/generated/client.ts'), 'export {}\n')
  execFileSync('git', ['init', '--quiet'], { cwd: directory })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: directory })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: directory })
  execFileSync('git', ['add', '.'], { cwd: directory })
  execFileSync('git', ['commit', '--quiet', '-m', 'initial'], { cwd: directory })
  return directory
}

afterEach(() => {
  for (const directory of temporaryRepositories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('generated API drift verifier', () => {
  it('accepts a clean tracked contract and generated client', () => {
    const directory = createRepository()
    const result = spawnSync(process.execPath, [verifierPath], {
      cwd: directory,
      encoding: 'utf8'
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Generated API files match the Git index')
  })

  it('rejects an unstaged contract even when generated output is staged', () => {
    const directory = createRepository()
    writeFileSync(resolve(directory, 'contracts/openapi.yaml'), 'openapi: 3.1.0\n')
    writeFileSync(
      resolve(directory, 'src/core/api/generated/client.ts'),
      'export const generated = true\n'
    )
    execFileSync('git', ['add', 'src/core/api/generated/client.ts'], { cwd: directory })

    const result = spawnSync(process.execPath, [verifierPath], {
      cwd: directory,
      encoding: 'utf8'
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('API generation inputs have unstaged changes')
  })

  it('rejects an unstaged Orval config even when generated output is staged', () => {
    const directory = createRepository()
    writeFileSync(resolve(directory, 'orval.config.ts'), 'export default { changed: true }\n')
    writeFileSync(
      resolve(directory, 'src/core/api/generated/client.ts'),
      'export const generated = true\n'
    )
    execFileSync('git', ['add', 'src/core/api/generated/client.ts'], { cwd: directory })

    const result = spawnSync(process.execPath, [verifierPath], {
      cwd: directory,
      encoding: 'utf8'
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('API generation inputs have unstaged changes')
  })
})
