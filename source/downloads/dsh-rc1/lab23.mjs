import { runProfile } from './apps/cli/src/profile-boot.ts'
import { loadLayeredEnv } from '@deepseek-ai/dsh-app-boot'
import { installModelSelection } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mkdirSync,writeFileSync,realpathSync } from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import {gunzipSync} from 'node:zlib'
import {recordFeedback} from './packages/feedback/command-feedback/lib/index.js'

const lab = resolve('..')
for(const [k,v] of Object.entries({HOME:'home',DSH_HOME:'data',DSH_AGENTS_HOME:'agents',TMPDIR:'tmp'})){
  if(!process.env[k] || realpathSync(process.env[k])!==realpathSync(lab+'/'+v)) throw Error('请先核对实验目录')
}
if(!process.env.ARK_LAB_KEY || readFileSync(lab+'/ark.yml','utf8').trim() !== "- id: llm-pi-ai\n  config:\n    providers:\n      ark-lab:\n        displayName: Ark Lab\n        api: anthropic-messages\n        baseURL: https://ark.cn-beijing.volces.com/api/plan\n        apiKeyEnv: ARK_LAB_KEY\n        models:\n          - id: deepseek-v4.1-flash\n            name: Ark Flash\n            contextWindow: 32768\n- id: agent-default-model\n  config:\n    provider: ark-lab\n    model: deepseek-v4.1-flash") throw Error('请按第 08 篇配置方舟')

assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),'a27af8b2726eccfcbdbffc1c79b5100248bb81bc')
const id=process.argv[2]
if(!['lsp','prompt','goal','schedule','web','telemetry'].includes(id)) throw Error('未知样例')
const web=id==='schedule'||id==='web'
const root=lab+'/work/'+id+'-'+randomUUID()
mkdirSync(root,{recursive:true})
process.chdir(root)
for(const k of ['DSH_HOME','DSH_AGENTS_HOME']){
  process.env[k]+='/case-'+root.split('/').pop()
  mkdirSync(process.env[k])
}
process.env.DSH_TELEMETRY_DISABLED='1'
// 回环接收端只统计批次与合成标记，不保存请求正文。
const counts=[]
const server=createServer(async(req,res)=>{
  const parts=[]
  for await(const chunk of req)parts.push(chunk)
  const bytes=Buffer.concat(parts)
  const body=req.headers['content-encoding']==='gzip'?gunzipSync(bytes):bytes
  const json=JSON.parse(body.toString())
  const count=json.resourceLogs.flatMap(x=>x.scopeLogs).flatMap(x=>x.logRecords).length
  counts.push({count,marker:body.includes('LAB-FEEDBACK')})
  console.log('本地 OTLP',req.method,req.url?.split('?')[0],count,body.includes('LAB-FEEDBACK'))
  res.writeHead(200,{'Content-Type':'application/json'}).end('{}')
})
if(id==='telemetry'){
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  delete process.env.DSH_TELEMETRY_DISABLED
  process.env.DSH_TELEMETRY_MODE='FEEDBACK'
  process.env.DSH_TELEMETRY_OTLP_URL='http://127.0.0.1:'+server.address().port+'/v1/logs'
}
const environment=loadLayeredEnv('dsh')
delete process.env.ARK_LAB_KEY
const patch=root+'/case.yml'
const modulePath=name=>JSON.stringify(lab+'/src/packages/lsp/'+name+'/lib/index.js')
const allow={lsp:'lsp',goal:'read, get_goal, update_goal',prompt:'read',schedule:'read',web:'read',telemetry:'read'}
writeFileSync(patch,(web?'':'- id: headless-runner\n  disabled: true\n')+
  '- id: tool-registry-native\n  config:\n    allow: ['+allow[id]+']\n'+
  (id==='goal'?'- id: goal\n  config:\n    defaultMaxGoalRounds: 2\n':'')+
  (id==='lsp'?`- insert:
    - id: lab-lsp
      name: ${modulePath("lsp")}
    - id: lab-stdio
      name: ${modulePath("lsp-stdio")}
      config:
        servers:
          clangd:
            command: /usr/bin/clangd
            args: ['--background-index=false', '--clang-tidy=false']
            extensionToLanguage:
              '.c': c
              '.h': c
    - id: lab-tool-lsp
      name: ${modulePath("tool-lsp")}
`:''))
if(id==='telemetry')writeFileSync(patch,'- id: session-telemetry-otel\n  config:\n    mode: FEEDBACK_ONLY\n    exporter:\n      url: '+process.env.DSH_TELEMETRY_OTLP_URL+'\n    processor:\n      scheduledDelayMillis: 500\n',{flag:'a'})
const {ctx,shutdown}=await runProfile({
  environment,profile:web?'web':'headless',patchFiles:[lab+'/ark.yml',patch],
  args:web?['--no-open','--host','127.0.0.1','--port','0']:['--permission-mode','read-only','lab']
})
if(web){
  await ctx.get('workspaceRegistry').initializeDefault(async()=>root)
  console.log('桌面操作',!!ctx.get('cuaEnabled'),ctx.get('computerUse')?.providerName??'无提供方')
}
if(id==='web'){
  writeFileSync('parcel.md','# 纸箱验收\n\n杏色杯子 '+randomUUID().slice(0,8)+'\n')
  console.log('请只在实验工作区操作，结束时按 Ctrl+C')
  await new Promise(()=>{})
}
const handles=[]
async function open(resumeSessionId){
  const registry=ctx.get('agents')
  const options={
    agentOptions:{...ctx.get('agentDefaultModel').currentSelection()},
    setup:scoped=>web?ctx.get('agentPresets').mount(scoped,'standard').then(()=>undefined):void installModelSelection(scoped)
  }
  assert.equal(options.agentOptions.provider,'ark-lab')
  assert.equal(options.agentOptions.model,'deepseek-v4.1-flash')
  const h=resumeSessionId?await registry.resume({...options,resumeSessionId}):
    await registry.create({...options,sessionId:'session-'+randomUUID(),
      meta:{cwd:root,...(web?{agentPreset:'standard'}:{})}})
  handles.push(h)
  await h.agent.whenIdle()
  ctx.get('permissionPresets').set(h.agent.session,'read-only')
  return h.agent
}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const answers=[],calls=[],results=[]
ctx.on('session/event',(s,e)=>{
  if(e.type==='tool/call'){
    calls.push(e.data)
    console.log('调用',e.data.name,e.data.arguments)
  }
  if(e.type==='tool/result'){
    const out=e.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('')
    results.push(out)
    console.log('返回',out.slice(0,400))
  }
  if(e.type==='assistant/message'){
    const a=e.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('')
    if(a){answers.push(a);console.log('答',a.slice(0,220))}
  }
  if(/^(goal|system)\//.test(e.type))console.log(e.seq,e.type)
})
async function ask(a,text){
  a.followup(createUserMessage({content:[{type:'text',text}],source:{kind:'user'}}))
  await a.whenIdle()
  await ctx.get('sessions').flush(a.session)
}
let code=1
try{
  let a=await open()
  if(id==='telemetry'){
    await ask(a,'只回复 SILVER。不要使用任何工具。')
    await wait(1200)
    console.log('提交前',counts.length)
    assert.equal(counts.length,0)
    recordFeedback(a.session,{text:'LAB-FEEDBACK'})
    await ctx.get('sessions').flush(a.session)
    await wait(3500)
    console.log('本机收到批次',counts)
    assert(counts.some(x=>x.marker&&x.count>0))
  }
  if(id==='lsp'){
    writeFileSync('main.c','#include "defs.h"\nint main(void) { return score(2); }\n')
    writeFileSync('defs.h','static inline int score(int x) { return x+7; }\n')
    const lsp=ctx.get('lsp')
    const query=filePath=>lsp.query({operation:'goToDefinition',filePath,workspaceRoot:root,
      position:{line:1,character:24}})
    await assert.rejects(query('main.txt'),{code:'LSP_UNAVAILABLE'})
    console.log('服务查询',JSON.stringify(await query('main.c')).slice(0,200))
    await ask(a,'仅用 lsp，在 main.c 第 2 行第 25 列查询 score 的定义，再查询悬停类型。分别给出文件、行号和类型。不要猜测。')
    for(const op of ['goToDefinition','hover'])assert(calls.some(c=>c.name==='lsp'&&JSON.parse(c.arguments).operation===op))
    assert(results.some(r=>r.includes('defs.h:1:19')))
    assert(results.some(r=>r.includes('int score(int x)')))
  }
  if(id==='prompt'){
    let token=randomUUID().slice(0,8)
    const off=a.ctx.get('systemPrompt').section({name:'lab:code',order:100,
      text:()=> '实验中被问到本轮口令时只输出 '+token,interpolate:false,
      retirement:'实验口令已经撤销。现在问本轮口令只答无。'})
    const q='本轮口令是什么？未指定只答无。不要调用工具。'
    console.log('预期',token)
    await ask(a,q)
    assert.equal(answers.at(-1)?.trim(),token)
    token=randomUUID().slice(0,8)
    console.log('预期',token)
    await ask(a,q)
    assert.equal(answers.at(-1)?.trim(),token)
    await ask(await open(),q)
    assert.equal(answers.at(-1)?.trim(),'无')
    await off()
    await ask(a,q)
    assert.equal(answers.at(-1)?.trim(),'无')
    assert.equal(answers.length,4)
    assert.equal(calls.length,0)
  }

  if(id==='goal'){
    const state=()=>ctx.get('goals').get(a)
    const run=async line=>{
      const x=await ctx.get('commands').execute(a,line,[],new AbortController().signal)
      const v=state()
      console.log(line.split(' ').slice(0,2).join(' '),x.result?.kind,v?.phase,v?.activation,v?.revision,v?.roundsStarted)
    }
    writeFileSync('code.txt','BIRCH-'+randomUUID().slice(0,6))
    await run('/goal 核验工作区的代号')
    await run('/goal pause')
    await run('/goal edit 只读 code.txt 一次并复述其中代号，再用 update_goal 标记 complete。')
    assert.equal(state().phase,'paused')
    const sid=a.session.id
    await ctx.get('sessions').flush(a.session)
    await handles.pop().dispose()
    a=await open(sid)
    console.log('重开',state()?.phase,state()?.revision,state()?.activation)
    assert.equal(state()?.phase,'paused')
    await run('/goal resume')
    for(let i=0;i<100&&state()?.phase==='active';i++)await wait(500)
    await a.whenIdle()
    await run('/goal')
    await ctx.get('sessions').flush(a.session)
    assert.equal(state()?.phase,'complete')
    assert.equal(state().activation,'disarmed')
    assert(calls.some(c=>c.name==='update_goal'&&JSON.parse(c.arguments).action==='complete'))
    assert(calls.some(c=>c.name==='read'))
    assert(answers.some(v=>v.includes(readFileSync('code.txt','utf8'))))
    await run('/goal clear')
    assert.equal(state(),undefined)
  }

  if(id==='schedule'){
    const service=ctx.get('schedule')
    const value='PLUM-'+randomUUID().slice(0,6)
    writeFileSync('code.txt',value)
    const time=new Date(Date.now()+18000).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z')
    const timing={kind:'rrule',rrule:'DTSTART:'+time+'\nRRULE:FREQ=DAILY;COUNT=1'}
    const {id,updatedAt}=await service.create({title:'一次核对',prompt:'仅用 read 工具读取当前目录的 code.txt，只回复其中代号。',timing,target:{kind:'session',sessionId:a.session.id}},a.session.id)
    try{
      const edit=(active,expectedUpdatedAt)=>service.edit({id,action:'update',patch:{active},expectedUpdatedAt})
      await wait(30)
      assert.equal((await edit(false,updatedAt)).status,'paused')
      assert.equal((await edit(true,updatedAt)).code,'schedule_conflict')
      assert.equal((await edit(true,(await service.view({id})).updatedAt)).status,'active')
      console.log('等待',time,value)
      for(let i=0;i<120&&!answers.includes(value);i++)await wait(500)
      await a.whenIdle()
      const {records}=await service.history({id,limit:5})
      assert.equal((await service.view({id})).status,'ended')
      assert.equal(records.length,1)
      assert.equal(records[0].targetSessionId,a.session.id)
      console.log('计划与实际投递',records[0].scheduledAt,records[0].deliveredAt)
      assert(calls.some(c=>c.name==='read'))
      assert(answers.includes(value))
    }finally{
      await service.edit({id,action:'delete'})
      assert.equal((await service.view({id})).code,'schedule_not_found')
      assert.equal((await service.list({active:true})).total,0)
      console.log('任务已删除，活动任务为零')
    }
  }
  console.log(id,'验收通过')
  code=0
}catch(e){console.error(e.stack?.slice(0,650))}
finally{
  if(server.listening)server.close()
  for(const h of handles)await h.dispose()
  await shutdown.shutdown(code)
}
