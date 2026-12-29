import { LlmAdapter } from '@deepseek-ai/dsh-llm'

export const name = 'box-replay'
export const inject = ['llm']

// 只用于新建的测试会话。首轮请求工具，下一轮原样读回工具消息。
class Replay extends LlmAdapter {
  async *stream({ tools, messages, signal }) {
    signal?.throwIfAborted()
    const reply = messages.findLast(m => m.role === 'tool' && m.toolCallId === 'box-1')
    if (!reply) {
      if (messages.some(m => m.role === 'assistant')) throw new Error('未收到工具回传')
      const ptc = process.env.BOX_PTC === '1'
      const name = ptc ? 'run_code' : 'box_count'
      if (!tools?.some(t => t.name === name)) throw new Error('缺少 ' + name)
      const args = ptc
        ? JSON.stringify({ code: 'inspect(await tools.box_count({ count: 25 }))', description: '验证装箱数' })
        : process.env.BOX_ARGS ?? '{"count":25}'
      const id = 'box-1'
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: args }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: args } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }
    const text = reply.content.filter(b => b.type === 'text').map(b => b.text).join('')
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

export function apply(ctx) {
  ctx.on('session/event', (_session, event) => {
    if (['tool/call', 'tool/result'].includes(event.type)) console.error('[session]', event.type)
  })
  ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'box_count') {
      console.error('[tools]', result.isError ? result.error.info?.code ?? 'ERROR' : result.value)
    }
  })
  ctx.llm.registerAdapter(['box-local'], new Replay())
}
