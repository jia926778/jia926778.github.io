// 在本目录的独立 CLI 上检查真实的工具事件，避免把任务正常结束当作工具成功。
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'box-check-'))
const cases = [
  [{ count: 25 }, 3],
  [{ count: 24 }, 2],
  [{ count: 0 }, 0],
  [{ count: -1 }, 'INVALID_ARGS'],
  [{ count: '25' }, 'INVALID_ARGS'],
  [{}, 'INVALID_ARGS'],
]
for (const [input, expected] of cases) {
  const run = spawnSync(process.execPath, [
    'node_modules/@deepseek-ai/dsh/lib/bin.js', 'headless',
    '--patch', 'overlay.yml', '--patch', 'replay.yml', '--json', '装箱',
  ], {
    encoding: 'utf8', timeout: 30000,
    env: {
      PATH: process.env.PATH, HOME: home,
      DSH_HOME: join(home, 'data'), DSH_AGENTS_HOME: join(home, 'agents'),
      BOX_ARGS: JSON.stringify(input),
    },
  })
  if (run.error) throw run.error
  assert.equal(run.status, 0, run.stderr)
  const events = run.stdout.trim().split('\n').map(line => JSON.parse(line))
  const calls = events.filter(e => e.type === 'tool_call')
  const results = events.filter(e => e.type === 'tool_result')
  assert.equal(calls.length, 1)
  assert.equal(results.length, 1)
  assert.equal(calls[0].tool, 'box_count')
  assert.deepEqual(calls[0].input, input)
  const [result] = results
  assert.equal(result.callId, calls[0].callId)
  assert.equal(result.status, typeof expected === 'number' ? 'completed' : 'error')
  if (result.status === 'completed') assert.equal(result.result, `需要 ${expected} 箱`)
  else assert.equal(result.error.code, expected)
  assert.equal(events.at(-1).type, 'final')
  assert.equal(events.at(-1).text, result.result)
  console.log('通过', JSON.stringify(input), expected)
}
