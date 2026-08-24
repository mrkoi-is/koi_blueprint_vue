/**
 * OpenAPI 代码生成漂移校验脚本。
 *
 * 验证 OpenAPI 契约、Orval/Prettier 配置与生成工具版本是否已由 Git 追踪，
 * 重新生成后的代码是否与 Git 暂存区索引一致，以及是否存在未追踪的生成文件。
 */
import { spawnSync } from 'node:child_process'

const contractPath = 'contracts/openapi.yaml'
const generatedPath = 'src/core/api/generated'
const generationInputPaths = [
  contractPath,
  'orval.config.ts',
  'package.json',
  'package-lock.json',
  '.prettierrc.json',
  '.prettierignore'
]

function runGit(args, options = {}) {
  const result = spawnSync('git', args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    ...options
  })

  if (result.error) throw result.error
  return result
}

const untrackedInputs = generationInputPaths.filter(
  (path) => runGit(['ls-files', '--error-unmatch', '--', path]).status !== 0
)
const unstagedInputs = runGit([
  'diff',
  '--no-ext-diff',
  '--quiet',
  '--exit-code',
  '--',
  ...generationInputPaths
])
const diff = runGit(['diff', '--no-ext-diff', '--exit-code', '--', generatedPath], {
  stdio: 'inherit'
})
const untracked = runGit(['ls-files', '--others', '--exclude-standard', '--', generatedPath])

let failed = false

if (untrackedInputs.length > 0) {
  console.error(`API generation inputs are not tracked by Git:\n${untrackedInputs.join('\n')}`)
  failed = true
}

if (unstagedInputs.status !== 0) {
  if (unstagedInputs.status !== 1) {
    console.error(`git diff failed with status ${unstagedInputs.status ?? 'unknown'}`)
  }
  console.error(
    'API generation inputs have unstaged changes. Stage the inputs and generated client together before verification.'
  )
  failed = true
}

if (diff.status !== 0) {
  if (diff.status !== 1) console.error(`git diff failed with status ${diff.status ?? 'unknown'}`)
  console.error(
    'Generated API files differ from the Git index. Regenerate and stage them together.'
  )
  failed = true
}

const untrackedFiles = untracked.stdout.trim()
if (untracked.status !== 0) {
  console.error(
    `Unable to inspect untracked generated files (status ${untracked.status ?? 'unknown'}).`
  )
  failed = true
} else if (untrackedFiles) {
  console.error(`Generated API files are not tracked by Git:\n${untrackedFiles}`)
  failed = true
}

if (failed) process.exit(1)

console.log('Generated API files match the Git index and are fully tracked.')
