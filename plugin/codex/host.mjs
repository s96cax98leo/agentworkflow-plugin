// 執行 workflow 腳本，把派工以 NDJSON 轉給呼叫端（`awf codex run`）。這裡只負責跑腳本，其餘判斷都在呼叫端。
// 用法：node host.mjs <腳本檔>
//   stdout（只走協定，一行一則）：
//     {"t":"agent","id":n,"prompt":…,"opts":{label,phase,agentType,schema,model}}
//     {"t":"phase"|"log","text":…}　{"t":"result","value":…}　{"t":"error","message":…}
//   stdin（回覆 agent）：{"id":n,"ok":true,"value":…} 或 {"id":n,"ok":false,"error":…}
//   stderr：腳本的 console 輸出
// 讀不懂的回覆、腳本丟錯、結果送不出去：送一則 error 後以非 0 結束。
import { readFileSync } from 'node:fs'
import process from 'node:process'

// 協定專用的寫入口；之後任何人寫 process.stdout（含 console.*）一律改到 stderr
const send = process.stdout.write.bind(process.stdout)
process.stdout.write = process.stderr.write.bind(process.stderr)

const pending = new Map()
let nextId = 0
let finished = false
let inputClosed = false

const emit = (msg) => { if (!finished) send(`${JSON.stringify(msg)}\n`) }

// 最後一則訊息：寫完才結束行程，之後不再送任何東西
function finish(line, code) {
  if (finished) return
  finished = true
  process.exitCode = code
  send(`${line}\n`, () => process.exit(code))
}

const fail = (e) => finish(JSON.stringify({ t: 'error', message: String((e && e.message) || e) }), 1)

process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
// 事件迴圈空了腳本卻還沒回傳（等著永遠不會完成的 promise）：不能當成功
process.on('exit', () => { if (!finished) process.exitCode = 1 })

function onReply(line) {
  let r = null
  try { r = JSON.parse(line) } catch { /* 下面一起判 */ }
  const wait = r && typeof r === 'object' ? pending.get(r.id) : undefined
  if (!wait || typeof r.ok !== 'boolean' || (r.ok && !('value' in r))) return fail(`讀不懂的回覆：${line.slice(0, 200)}`)
  pending.delete(r.id)
  if (r.ok) wait.resolve(r.value)
  else wait.reject(new Error(String(r.error ?? '派工失敗')))
}

function onClose() {
  inputClosed = true
  if (pending.size) fail('回覆管道已關閉，還有派工沒有回覆')
}

let buffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buffer += chunk
  let at
  while (!finished && (at = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, at)
    buffer = buffer.slice(at + 1)
    onReply(line)
  }
})
// 結尾沒有換行的殘段是不完整的回覆
process.stdin.on('end', () => (buffer ? fail(`回覆不完整：${buffer.slice(0, 200)}`) : onClose()))
process.stdin.on('error', fail)

// ── 腳本看得到的全域 ──
function agent(prompt, opts = {}) {
  if (inputClosed) { fail('回覆管道已關閉，不能再派工'); return new Promise(() => {}) }
  const { label, phase, agentType, schema, model } = opts
  const id = ++nextId
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    emit({ t: 'agent', id, prompt, opts: { label, phase, agentType, schema, model } })
  })
}

// 某一項 throw（同步或非同步）時該項是 null，不影響其他項
const orNull = async (run) => { try { return await run() } catch (e) { process.stderr.write(`項目失敗：${(e && e.message) || e}\n`); return null } }
const parallel = (thunks) => Promise.all(thunks.map((thunk) => orNull(thunk)))
// 每一項依序走完各階段；某階段 throw 就回 null、跳過後面的階段
const pipeline = (items, ...stages) => Promise.all(items.map((item, index) => orNull(async () => {
  let value = item
  for (const stage of stages) value = await stage(value, item, index)
  return value
})))

const globals = {
  args: {},
  agent,
  parallel,
  pipeline,
  phase: (text) => emit({ t: 'phase', text: String(text) }),
  log: (text) => emit({ t: 'log', text: String(text) }),
  budget: { total: null, spent: () => 0, remaining: () => Infinity },
  workflow: async () => { throw new Error('這個執行器不支援 workflow()') },
}

async function main(file) {
  if (!file) throw new Error('用法：node host.mjs <腳本檔>')
  const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^export const meta = /m, 'const meta = ')
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
  const script = new AsyncFunction(...Object.keys(globals), source)
  const value = await script(...Object.values(globals))
  finish(JSON.stringify({ t: 'result', value: value === undefined ? null : value }), 0)
}

main(process.argv[2]).catch(fail)
