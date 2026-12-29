import { runProfile } from './apps/cli/src/profile-boot.ts'
import { loadLayeredEnv } from '@deepseek-ai/dsh-app-boot'
import { installModelSelection } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { setApprovalPolicy } from '@deepseek-ai/dsh-user-approval'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const lab = resolve('..')
import { mkdirSync,writeFileSync,realpathSync } from 'node:fs'
for(const [k,v] of Object.entries({HOME:'home',DSH_HOME:'data',DSH_AGENTS_HOME:'agents',TMPDIR:'tmp'})){
  if(!process.env[k] || realpathSync(process.env[k])!==realpathSync(lab+'/'+v)) throw Error('请先核对实验目录')
}
if(!process.env.ARK_LAB_KEY || readFileSync(lab+'/ark.yml','utf8').trim() !== "- id: llm-pi-ai\n  config:\n    providers:\n      ark-lab:\n        displayName: Ark Lab\n        api: anthropic-messages\n        baseURL: https://ark.cn-beijing.volces.com/api/plan\n        apiKeyEnv: ARK_LAB_KEY\n        models:\n          - id: deepseek-v4.1-flash\n            name: Ark Flash\n            contextWindow: 32768\n- id: agent-default-model\n  config:\n    provider: ark-lab\n    model: deepseek-v4.1-flash") throw Error('请按第 08 篇配置方舟')
mkdirSync(lab+'/cases',{recursive:true})
mkdirSync(lab+'/cases/manual')
writeFileSync(lab+'/manual43.yml',"- id: headless-runner\n  disabled: true\n- id: tool-registry-native\n  config:\n    allow: [read]\n- id: compaction-basic\n  config:\n    headroomTokens: 4096\n    thresholdRatio: 0.8\n    retainTail: false\n    quoteTokens: 0\n    maxTokens: 2048\n    minSummaryTokens: 256",{flag:'wx'})
process.chdir(lab+'/cases/manual')
process.env.DSH_TELEMETRY_DISABLED='1'
const environment = loadLayeredEnv('dsh')
delete process.env.ARK_LAB_KEY
const {ctx,shutdown} = await runProfile({
  environment, profile:'headless',
  patchFiles:[lab+'/ark.yml',lab+'/manual43.yml'],
  args:['--permission-mode','read-only','lab']
})
let code=1
try {
  const sessionId='session-'+randomUUID()
  const handle=await ctx.get('agents').create({
    sessionId, meta:{cwd:process.cwd()},
    agentOptions:{...ctx.get('agentDefaultModel').currentSelection()},
    setup:scoped=>{ installModelSelection(scoped) }
  })
  const agent=handle.agent, s=agent.session
  console.log('会话',sessionId)
  await agent.whenIdle()
  ctx.get('permissionPresets').set(s,'read-only')
  const signal=new AbortController().signal
  const run=async line=>{
    const x=await ctx.get('commands').execute(agent,line,[],signal)
    console.log(line,x?.result?.kind,x?.result?.text?.slice(0,100))
  }
  const meter=()=>ctx.get('tokenMeter').measure(s).totalTokens
  await run('/compact')
  await run('/plan')
  await run('/plan off')
  await run('/goal')
  await run('/goal edit')
  const spill=await ctx.get('spillStore').saveText({owner:{sessionId},source:{kind:'session-reference',sessionId,label:'demo'},suggestedName:'lab.txt',content:'MINT-25'})
  console.log('spill',spill.bytes,readFileSync(spill.locator,'utf8')==='MINT-25')
  // 此处只请求决定，不执行写操作。发布会话事件的过程中不能同步追加审计记录。
  setApprovalPolicy(s,'never')
  const approver=ctx.get('approval')
  try{await approver.request({agent,toolName:'write',signal})}catch(e){console.log('idle',e.message.slice(0,60))}
  let decision
  const off=ctx.on('session/event',(session,e)=>{
    if(session!==s)return
    if(e.type==='step/start'&&!decision)decision=Promise.resolve().then(()=>approver.request({agent,toolName:'write',reason:'不执行写入，仅验证无交互审批结果',signal}))
    if(e.type==='assistant/message') console.log('回答',e.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join(''))
    if(e.type.startsWith('compaction/'))console.log(e.type,e.data.turn??null)
  })
  const ask=async text=>{
    agent.followup(createUserMessage({content:[{type:'text',text}],source:{kind:'user'}}))
    await agent.whenIdle()
    await ctx.get('sessions').flush(s)
  }
  await ask('记住验收码 JADE-918，仅回答已记录，不调用工具。'+'blue mug in an empty carton. '.repeat(310))
  console.log('decision',await decision,'before',meter())
  await run('/compact')
  console.log('after',meter())
  await ask('最初的验收码是什么？不使用工具，只答代号。')
  const result=await ctx.get('sessionSearch').searchSession({sessionId,query:'JADE-918'})
  console.log('search',result.complete,result.items.length)
  off()
  await handle.dispose()
  code=0
} catch(e) {console.error(e.stack?.slice(0,450))}
await shutdown.shutdown(code)
