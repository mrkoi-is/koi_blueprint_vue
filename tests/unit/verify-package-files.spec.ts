import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const verifierPath = resolve(process.cwd(), 'scripts/verify-package-files.mjs')
const temporaryRepositories: string[] = []

function createPackageRepository(): string {
  const directory = mkdtempSync(resolve(tmpdir(), 'koi-package-verifier-'))
  temporaryRepositories.push(directory)
  mkdirSync(resolve(directory, 'src'), { recursive: true })
  writeFileSync(resolve(directory, 'LICENSE'), 'MIT\n')
  writeFileSync(resolve(directory, 'README.md'), '# Fixture\n')
  writeFileSync(resolve(directory, 'index.html'), '<main></main>\n')
  writeFileSync(resolve(directory, 'src/main.ts'), 'export {}\n')
  writeFileSync(resolve(directory, '.gitignore'), 'src/auto-imports.d.ts\n')
  writeFileSync(
    resolve(directory, 'package.json'),
    JSON.stringify({
      name: 'koi-package-verifier-fixture',
      version: '1.0.0',
      files: ['index.html', 'src/']
    })
  )
  execFileSync('git', ['init', '--quiet'], { cwd: directory })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: directory })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: directory })
  execFileSync('git', ['add', '.'], { cwd: directory })
  execFileSync('git', ['commit', '--quiet', '-m', 'initial'], { cwd: directory })
  return directory
}

function runVerifier(directory: string) {
  return spawnSync(process.execPath, [verifierPath], {
    cwd: directory,
    encoding: 'utf8'
  })
}

afterEach(() => {
  for (const directory of temporaryRepositories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('npm package file verifier', () => {
  it('accepts a package containing only tracked allowed files', () => {
    const directory = createPackageRepository()

    const result = runVerifier(directory)

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Verified 5 tracked package files')
  })

  it('rejects an untracked file that would enter an allowed package directory', () => {
    const directory = createPackageRepository()
    writeFileSync(resolve(directory, 'src/local-only.ts'), 'export const localOnly = true\n')

    const result = runVerifier(directory)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Package files are not tracked by Git')
    expect(result.stderr).toContain('src/local-only.ts')
  })

  it('rejects an ignored generated declaration that npm would otherwise include', () => {
    const directory = createPackageRepository()
    writeFileSync(resolve(directory, 'src/auto-imports.d.ts'), 'declare const generated: true\n')

    const result = runVerifier(directory)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Package files are not tracked by Git')
    expect(result.stderr).toContain('src/auto-imports.d.ts')
  })
})
