/**
 * E2E 测试预览服务器启动脚本。
 *
 * 负责构建生产包并启动预览服务，供 Playwright 测试使用。
 */
import { spawn } from 'node:child_process'

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const port = process.env.E2E_PORT ?? '4173'
const environment = {
  ...process.env,
  VITE_USE_MOCK: 'true',
  VITE_ROUTE_MODE: 'dynamic'
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options })
    child.once('error', reject)
    child.once('exit', (code, signal) => resolve({ code, signal }))
  })
}

const build = await run(npmCommand, ['run', 'build'], { env: environment })
if (build.code !== 0) process.exit(build.code ?? 1)

const preview = spawn(npmCommand, ['run', 'preview', '--', '--host', '127.0.0.1', '--port', port], {
  stdio: 'inherit',
  env: environment
})

function stopPreview() {
  if (!preview.killed) preview.kill('SIGTERM')
}

process.once('SIGINT', stopPreview)
process.once('SIGTERM', stopPreview)

const result = await new Promise((resolve, reject) => {
  preview.once('error', reject)
  preview.once('exit', (code, signal) => resolve({ code, signal }))
})

process.exit(result.code ?? 1)
