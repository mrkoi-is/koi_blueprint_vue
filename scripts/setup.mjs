import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
const tool = fileURLToPath(new URL('./performance/migrate.py', import.meta.url))
if (process.argv[2] !== '--performance-upgrade') {
  console.error('Usage: node scripts/setup.mjs --performance-upgrade --help')
  process.exit(2)
}
const result = spawnSync(
  process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
  ['-B', tool, ...process.argv.slice(3)],
  { stdio: ['ignore', 'inherit', 'inherit'] }
)
if (result.error) console.error(result.error.message)
process.exit(result.status ?? 2)
