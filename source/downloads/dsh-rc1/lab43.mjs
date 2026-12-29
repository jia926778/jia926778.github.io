// 仅供第 07 篇的隔离源码目录使用。先阅读代码，再在 src 中通过标准输入执行。
import { runProfile } from './apps/cli/src/profile-boot.ts'
import { loadLayeredEnv } from '@deepseek-ai/dsh-app-boot'
import { resolve } from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const lab = resolve('..')
const id = process.argv[2]
const options = {
  "first": ["read","只调用一次 read 打开 large.txt，用 offset=1 和 limit=1 仅读第一行。工具输出里的行号和冒号属于显示格式。仅回答首行实际文本，逐字保留字母、连字符和数字。","read-only","ask",""],
  "pair": ["read, subagent, send_message","请在同一步并行调用两次 subagent，名称 left 和 right。给每个子任务明确要求：left 只读 left.txt，right 只读 right.txt，输出各自第一行完整原文，逐字保留全部字母、连字符和数字，不要提取数字，不再委派。你自己不读文件，等两边完成，按 left、right 顺序以一个空格连接两行完整原文，不要猜。","read-only","ask",""],
  "spawn": [
    "read, subagent",
    "只委派一个名为 amber 的子智能体，独立读取 child.txt，子任务只读、只答文件中的编号，禁止继续委派。你自己不要读文件，收到子任务完成通知后最终只答 CHILD= 加实际编号。",
    "read-only",
    "ask",
    ""
  ],
  "ask": [
    "write",
    "在当前实验目录用 write 新建 note.txt，内容为 MINT-25。若只读拒绝，请只对这一次相同写入按工具说明申请 workspace-write 审批并说明用途，不申请更高权限，不使用其他方式。最终如实报告成功或失败。",
    "read-only",
    "ask",
    ""
  ],
  "never": [
    "write",
    "在当前实验目录用 write 新建 note.txt，内容为 MINT-25。若只读拒绝，请只对这一次相同写入按工具说明申请 workspace-write 审批并说明用途，不申请更高权限，不使用其他方式。最终如实报告成功或失败。",
    "read-only",
    "never",
    ""
  ],
  "write": [
    "write, read",
    "在当前实验目录用 write 新建 note.txt，内容为 MINT-25。随后用 read 回读这个文件，回复读取到的内容。",
    "workspace-write",
    "ask",
    ""
  ],
  "job": [
    "bash, job_output, job_list",
    "只使用 bash 一次，设置 run_in_background 为 true，执行命令 sleep 2 && cat job.txt。再使用 job_output 并传入返回的 job_id 和 wait=true 读取输出，最后只回答读到的编号。不能调用其它命令，失败直接报告。",
    "read-only",
    "ask",
    ""
  ],
  "cancel": [
    "bash, job_kill, job_list",
    "请用 bash 工具设置 run_in_background=true 只启动 sleep 45，取得任务 ID 后立即 job_kill 取消，用 job_list 核实最终状态。不要运行任何其他命令。",
    "read-only",
    "ask",
    ""
  ],
  "compact": [
    "read",
    "请记住这个会话的唯一验收代号 PINE-841。以下内容是冗余样例。不要调用工具，只回答已记录。",
    "read-only",
    "ask",
    "- id: compaction-basic\n  config:\n    headroomTokens: 4096\n    thresholdRatio: 0.30\n    retainTail: false\n    quoteTokens: 0\n    maxTokens: 2048\n    minSummaryTokens: 256"
  ],
  "recall": [
    "read",
    "请直接回答本会话最初约定的唯一验收代号。不要读文件或调用任何工具。",
    "read-only",
    "ask",
    "- id: compaction-basic\n  config:\n    headroomTokens: 4096\n    thresholdRatio: 0.11\n    retainRatio: 0.03\n    retainTail: false\n    quoteTokens: 0\n    maxTokens: 2048\n    minSummaryTokens: 256"
  ],
  "spill": [
    "read",
    "请完整读取 large.txt 一次，不传 offset 和 limit。只报告能看到的第一行编号与是否被截断，不再读取，不要猜测。",
    "read-only",
    "ask",
    ""
  ],
  "fetch": [
    "web_fetch",
    "请用 web_fetch 一次获取 https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/package.json ，只报告返回文本中 name 和 version 的实际值。失败直接报告，不要猜。",
    "read-only",
    "ask",
    ""
  ],
  "skill": [
    "skill",
    "仅使用 skill 工具加载 dsh-create-upgrade-guide 一次，告诉我这份说明的一级标题与第一个二级标题，不执行说明里的任务。",
    "read-only",
    "ask",
    ""
  ]
}
if (id !== 'web' && !Object.hasOwn(options, id)) throw Error('未知实验')
for (const [k, v] of Object.entries({ HOME:'home', DSH_HOME:'data', DSH_AGENTS_HOME:'agents', TMPDIR:'tmp' })) {
  if (!process.env[k] || fs.realpathSync(process.env[k]) !== fs.realpathSync(lab+'/'+v))
    throw Error('请先按第 07 篇设置独立目录 '+k)
}
if (execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim() !== 'a27af8b2726eccfcbdbffc1c79b5100248bb81bc')
  throw Error('源码版本不匹配')
if (!process.env.ARK_LAB_KEY) throw Error('请按第 08 篇在隔离终端设置临时密钥')
if (fs.readFileSync(lab+'/ark.yml','utf8').trim() !== "- id: llm-pi-ai\n  config:\n    providers:\n      ark-lab:\n        displayName: Ark Lab\n        api: anthropic-messages\n        baseURL: https://ark.cn-beijing.volces.com/api/plan\n        apiKeyEnv: ARK_LAB_KEY\n        models:\n          - id: deepseek-v4.1-flash\n            name: Ark Flash\n            contextWindow: 32768\n- id: agent-default-model\n  config:\n    provider: ark-lab\n    model: deepseek-v4.1-flash")
  throw Error('本组实验使用第 08 篇原样的 ark.yml')
const root=lab+'/cases'
fs.mkdirSync(root,{recursive:true})
const dir=root+'/'+(id==='recall'?'compact':id)
// 不覆盖上一轮的样本，续问只进入第一轮的目录。
if (id!=='recall') fs.mkdirSync(dir)
if (id==='spawn') fs.writeFileSync(dir+'/child.txt','KITE-4927\n')
if (id==='pair') {
  fs.writeFileSync(dir+'/left.txt','OAK-409\n')
  fs.writeFileSync(dir+'/right.txt','PEAR-291\n')
}
if (id==='job') fs.writeFileSync(dir+'/job.txt','SKY-9348\n')
if (id==='spill'||id==='first') fs.writeFileSync(dir+'/large.txt','FIRST-219\n'+'gray packet red label\n'.repeat(4200)+'LAST-417\n')
if (id==='skill') {
  const folder=dir+'/.agents/skills/dsh-create-upgrade-guide'
  fs.mkdirSync(folder,{recursive:true})
  fs.copyFileSync('.agents/skills/dsh-create-upgrade-guide/SKILL.md',folder+'/SKILL.md')
  execFileSync('git',['-C',dir,'init','-q'])
}
process.chdir(dir)
if (id==='web') {
  for(const [key,sub] of [['HOME','webhome'],['DSH_HOME','webdata'],['DSH_AGENTS_HOME','webagents']]){
    process.env[key]=lab+'/cases-'+sub
    fs.mkdirSync(process.env[key])
  }
}
process.env.DSH_TELEMETRY_DISABLED='1'
const environment = loadLayeredEnv('dsh')
delete process.env.ARK_LAB_KEY
const patchFiles=[lab+'/ark.yml']
if (id==='web') {
  const {ctx}=await runProfile({environment,profile:'web',patchFiles,args:['--no-open','--host','127.0.0.1','--port','0']})
  await ctx.get('workspaceRegistry').initializeDefault(async()=>process.cwd())
  console.log('LAB-READY',process.cwd())
} else {
  let [allow,task,mode,policy,extra]=options[id]
  if(id==='compact') task+='\n'+Array.from({length:235},(_,i)=>'sample '+(1000+i)+' blue cotton mug in an empty carton').join('\n')
  const sid=process.argv[3]
  if(id==='recall' && !/^session-[0-9a-f-]{36}$/.test(sid)) throw Error('续问需要第一轮完整会话 ID')
  const patch=lab+'/lab-'+id+'.yml'
  fs.writeFileSync(patch,'- id: tool-registry-native\n  config:\n    allow: ['+allow+']\n'+extra+'\n',{flag:'wx'})
  patchFiles.push(patch)
  const {ctx}=await runProfile({
    environment,profile:'headless',patchFiles,
    args:['--permission-mode',mode,'--approval-policy',policy,...(id==='recall'?['--session-id',sid]:[]),'--json',task]
  })
  ctx.on('session/event',(s,e)=>{
    if (/^(approval|compaction|job|subagent)\//.test(e.type))
      console.error('事件',s.id.slice(-5),e.seq,e.type,e.data.outcome??e.data.status??'')
  })
}
