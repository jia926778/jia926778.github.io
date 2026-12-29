import Schema from '@deepseek-ai/schemastery'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'

export const name = 'box-demo'
export const inject = ['tools']
export const Config = Schema.object({
  capacity: Schema.number().step(1).min(1).max(10000).default(12),
})

export function apply(ctx, { capacity }) {
  ctx.tools.register(defineTool({
    name: 'box_count',
    description: '计算装完一批物品所需的最少箱数，允许最后一箱装不满。',
    parameters: {
      count: { type: 'integer', required: true, description: '物品总数，0 到 1000000' },
    },
    output: {
      schema: { type: 'integer' },
      render: (_args, value) => [{ type: 'text', text: `需要 ${value} 箱` }],
    },
    async execute({ count }) {
      if (count < 0 || count > 1000000) {
        throw new ToolArgsError(['count 必须在 0 到 1000000 之间'])
      }
      return Math.ceil(count / capacity)
    },
  }))
  console.error('[box] ready', capacity)
  ctx.effect(() => () => console.error('[box] dispose', capacity))
}
