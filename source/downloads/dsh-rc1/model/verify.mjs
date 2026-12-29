// 用于单次、单工具、成功装箱的样例。最终自然语言另行核对。
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [prefix, mode, count, capacity] = process.argv.slice(2)
assert(prefix && ['native', 'ptc'].includes(mode), '用法：node verify.mjs 文件前缀 native或ptc 件数 容量')
assert(/^\d+$/.test(count) && +count <= 1000000 && /^[1-9]\d*$/.test(capacity) && +capacity <= 10000, '请核对件数与容量')
const lines = suffix => readFileSync(prefix + suffix, 'utf8').split(/\r?\n/).filter(Boolean)
const events = lines('.jsonl').map(line => JSON.parse(line))
const trace = lines('.log').filter(line => line.startsWith('[lab] ')).map(line => JSON.parse(line.slice(6)))
function one(type) {
  const matches = events.filter(e => e.type === type)
  assert.equal(matches.length, 1, '预期恰好一个 ' + type)
  return matches[0]
}
const call = one('tool_call')
const result = one('tool_result')
const final = one('final')
const expected = Math.ceil(+count / +capacity)
assert(events.indexOf(call) < events.indexOf(result) && events.indexOf(result) < events.indexOf(final))
assert(typeof call.callId === 'string' && call.callId.length > 0)
assert.equal(call.tool, mode === 'ptc' ? 'run_code' : 'box_count')
if (mode === 'native') assert.deepEqual(call.input, { count: +count })
assert.equal(result.callId, call.callId)
assert.deepEqual(trace, [{ root: call.callId, tool: 'box_count', args: { count: +count }, value: expected }])
assert.equal(result.status, 'completed')
assert.equal(result.result.trim(), mode === 'ptc' ? String(expected) : '需要 ' + expected + ' 箱', '返回给模型的工具消息不符')
assert.equal(final.reason.kind, 'completed')
assert(final.text?.trim(), '没有最终答复')
console.log('调用、参数和工具返回一致。请人工核对最终答复', { expected, text: final.text })
