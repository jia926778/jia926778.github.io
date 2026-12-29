// 只在独立实验目录中加载。记录两个示例的参数与规范值，不替模型决定调用。
export const name = 'lab-observer'
export const inject = ['tools']

export function apply(ctx) {
  const allow = ['box_count', 'greet']
  ctx.on('agent/created', ({ agent }) => {
    agent.ctx.tools.restrict({ allow })
  })
  ctx.tools.guard(exec => {
    if (!allow.includes(exec.name) && exec.name !== 'run_code') return '本实验只允许示例工具'
  })
  ctx.on('tools/result', (exec, result) => {
    if (!allow.includes(exec.name)) return
    console.error('[lab]', JSON.stringify({
      root: exec.rootCallId,
      tool: exec.name,
      args: exec.arguments,
      ...(result.isError ? { error: result.error.info?.code ?? 'ERROR' } : { value: result.value }),
    }))
  })
}
