import { spawnSync } from 'node:child_process'

const expectedFiles = ['LICENSE', 'README.md', 'index.html', 'package.json', 'src/main.ts']

const allowedFiles = new Set([
  '.env.development',
  '.env.example',
  '.env.production',
  '.nvmrc',
  '.prettierignore',
  '.prettierrc.json',
  'CHANGELOG.md',
  'LICENSE',
  'README.md',
  'env.d.ts',
  'eslint.config.js',
  'index.html',
  'orval.config.ts',
  'package.json',
  'playwright.config.ts',
  'tsconfig.app.json',
  'tsconfig.json',
  'tsconfig.node.json',
  'vite.config.ts',
  'vitest.config.ts'
])

const allowedDirectories = ['contracts/', 'docs/', 'mock/', 'public/', 'scripts/', 'src/', 'tests/']
const forbiddenSegments = new Set([
  '.git',
  '.github',
  '.husky',
  '.omx',
  '.vscode',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results'
])

function runPackDryRun() {
  const npmExecPath = process.env.npm_execpath
  const command = npmExecPath ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const args = npmExecPath
    ? [npmExecPath, 'pack', '--dry-run', '--json', '--ignore-scripts']
    : ['pack', '--dry-run', '--json', '--ignore-scripts']
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    encoding: 'utf8'
  })

  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || result.stdout.trim() || 'npm pack dry-run failed')
  }

  const manifests = JSON.parse(result.stdout)
  if (!Array.isArray(manifests) || manifests.length !== 1 || !Array.isArray(manifests[0].files)) {
    throw new Error('npm pack returned an unexpected manifest')
  }

  return manifests[0].files.map(({ path }) => path.replaceAll('\\', '/'))
}

function getTrackedFiles() {
  const result = spawnSync('git', ['ls-files', '--cached', '-z'], {
    cwd: process.cwd(),
    encoding: 'utf8'
  })

  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || 'Unable to inspect Git-tracked package files')
  }

  return new Set(result.stdout.split('\0').filter(Boolean))
}

function isAllowed(path) {
  return (
    allowedFiles.has(path) || allowedDirectories.some((directory) => path.startsWith(directory))
  )
}

function containsForbiddenSegment(path) {
  return path.split('/').some((segment) => forbiddenSegments.has(segment))
}

const packageFiles = runPackDryRun()
const trackedFiles = getTrackedFiles()
const missingFiles = expectedFiles.filter((path) => !packageFiles.includes(path))
const unexpectedFiles = packageFiles.filter((path) => !isAllowed(path))
const forbiddenFiles = packageFiles.filter(containsForbiddenSegment)
const untrackedFiles = packageFiles.filter((path) => !trackedFiles.has(path))

if (
  missingFiles.length ||
  unexpectedFiles.length ||
  forbiddenFiles.length ||
  untrackedFiles.length
) {
  if (missingFiles.length)
    console.error(`Missing required package files:\n${missingFiles.join('\n')}`)
  if (unexpectedFiles.length)
    console.error(`Unexpected package files:\n${unexpectedFiles.join('\n')}`)
  if (forbiddenFiles.length) console.error(`Forbidden package files:\n${forbiddenFiles.join('\n')}`)
  if (untrackedFiles.length)
    console.error(`Package files are not tracked by Git:\n${untrackedFiles.join('\n')}`)
  process.exitCode = 1
} else {
  console.log(
    `Verified ${packageFiles.length} tracked package files; no local state or generated artifacts found.`
  )
}
