// sdlc-build.js 的乾跑情境：走預設乾跑碰不到的分支。

import { FIX_SUBTASKS, SAMPLE_SUBTASKS, recipeScenarios, kgScenarios, decisionScenarios } from './_helpers.mjs'

const NONE = () => null
const out = (r) => r.out || {}
// 缺件情境不覆寫 profile：smoke_init 會用乾跑經過的 phases 檢查 test_first 開關，斷言要在兩種順序下都成立

// 參數形狀（SH-9～SH-12）：形狀錯在第一次派工前 halted；斷言 halted、halt_reason、missing 空陣列、trace、派工數 0（不 throw 由乾跑報告的 errs 擋）
const shapeCase = ([name, args, key]) => ({
  name: `參數形狀：${name} → halted、派工數 0、missing 空陣列、帶 trace`,
  args,
  expect: (r) => {
    const o = r.out || {}
    return [
      ...(o.halted === true && /參數形狀錯誤/.test(o.halt_reason || '') && (o.halt_reason || '').includes(key) ? [] : [`要 halted 且 halt_reason 含「參數形狀錯誤」與 ${key}：${JSON.stringify(o.halt_reason)}`]),
      ...(Array.isArray(o.missing) && o.missing.length === 0 ? [] : [`missing 要是空陣列：${JSON.stringify(o.missing)}`]),
      ...(Array.isArray(o.trace) ? [] : ['要帶 trace']),
      ...(r.labels.length === 0 ? [] : [`形狀錯不該派工：${r.labels.join(',')}`]),
    ]
  },
})

// ---- build-gate-baseline（BG-1～BG-6、BG-10）：紅燈基線與 early test ----
// 除 BG-6 外都不覆寫 test_first（見上方註解：smoke_init 檢查 phases）；乾跑（check_workflows.mjs 的 checkTestFirst）會擋寫死，BG-6 在情境上用例外欄位宣告唯一例外（欄位名見該函式）
const bgProfile = (build) => (p) => ({ stages: { ...(p.stages || {}), build: { ...((p.stages || {}).build || {}), ...build } } })
// 讀內嵌 profile 的 test_first、不覆寫（smoke_init 用整份乾跑經過的 phases 檢查開關，固定成另一種會讓 Red／Tests 混進去）。
// 情境依序執行：profile 函式先被呼叫，expect 再讀同一個情境記下的值；判斷和 sdlc-build.js 一樣（只有 === false 才是補測試）
const readTestFirst = () => {
  const seen = { tf: null }
  return { seen, profile: (p) => { seen.tf = ((((p || {}).stages || {}).build) || {}).test_first !== false; return {} } }
}
// 兩個互不相依的子任務：A（code）與 B（doc），同一層
const BG_SUBS = () => [
  { id: 'a1', title: '後端', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['pytest a'] },
  { id: 'b1', title: '文件', kind: 'doc', owns: ['docs/b.md'], depends_on: [], acceptance: ['文件更新'] },
]
const baseFake = (tests) => (b) => ({ ...b, status: 'done', payload: { ...b.payload, tests } })
const red = (command) => ({ command, result: 'fail' })
const BG_ON = bgProfile({ red_baseline: true })
const bgPrompts = (r) => Object.fromEntries(Object.entries(r.prompts).filter(([l]) => l.startsWith('Implement:') || l.startsWith('integrate:')))
let BG_OFF = null // 關閉時的派工單（關閉情境先跑，後面的取不到基線情境逐字比對）
const sameAsOff = (r) => {
  const errs = []
  if (!BG_OFF) return ['缺關閉時的對照（情境順序）']
  const cur = bgPrompts(r)
  for (const k of Object.keys(BG_OFF)) if (cur[k] !== BG_OFF[k]) errs.push(`${k} 的派工單和關閉時不同`)
  if (Object.keys(cur).length !== Object.keys(BG_OFF).length) errs.push('派工數和關閉時不同')
  if (r.labels.some((l) => l.startsWith('baseline:')) === false) errs.push('開啟時應該有派取基線的 agent')
  if (out(r).baselines !== undefined) errs.push(`取不到基線時回傳不該有 baselines：${JSON.stringify(out(r).baselines)}`)
  return errs
}
const bgOffCase = (name, build) => ({
  name: `BG-10 關閉：${name} → 不派 baseline: 的 agent、回傳沒有 baselines`,
  profile: bgProfile(build), args: { subtasks: BG_SUBS() },
  fakes: { 'baseline:layer1': baseFake([red('tests::t_red')]) },
  expect: (r) => {
    const errs = []
    if (r.labels.some((l) => l.startsWith('baseline:'))) errs.push(`不該派取基線：${r.labels.join(' → ')}`)
    if (out(r).baselines !== undefined) errs.push('回傳不該有 baselines')
    if (/基線/.test(Object.values(r.prompts).join('\n'))) errs.push('派工單不該出現基線字樣')
    if (!BG_OFF) BG_OFF = bgPrompts(r)
    else for (const k of Object.keys(BG_OFF)) if (r.prompts[k] !== BG_OFF[k]) errs.push(`${k} 的派工單和第一個關閉情境不同`)
    return errs
  },
})
const bgFail = (name, fake) => ({
  name: `BG-3 取不到基線：${name} → 派工單與關閉時逐字相同、不帶 baselines`,
  profile: BG_ON, args: { subtasks: BG_SUBS() }, fakes: { 'baseline:layer1': fake },
  expect: (r) => { const errs = sameAsOff(r); if (out(r).halted) errs.push(`不該 halted：${out(r).halt_reason}`); return errs },
})

// ---- build-limits（BL-1、BL-2、BL-4、BL-5、BL-6）：整合句與同層上限 ----
// 追蹤同時進行的數目：每個假 agent 進來 +1、讓出幾輪事件迴圈、出去 -1
const concTracker = () => {
  const st = { cur: 0, max: 0, byPrefix: {} }
  const wrap = (prefix) => async (base) => {
    st.cur++
    st.max = Math.max(st.max, st.cur)
    st.byPrefix[prefix] = Math.max(st.byPrefix[prefix] || 0, st.cur)
    for (let i = 0; i < 5; i++) await new Promise((res) => setTimeout(res, 0))
    st.cur--
    return { ...base, status: 'done' }
  }
  return { st, wrap }
}
const BL_SUBS = () => ['a', 'b', 'c', 'd'].map((x) => ({ id: `${x}1`, title: `任務${x}`, kind: 'code', owns: [`src/${x}.rs`], depends_on: [], acceptance: [`測 ${x}`] }))
const BL_LABELS = ['Implement:a1', 'Implement:b1', 'Implement:c1', 'Implement:d1']
const blProfile = (v) => (p) => ({ parallelism: { ...(p.parallelism || {}), ...(v === undefined ? {} : { max_parallel_tasks: v }) } })
const blCase = (name, v, check) => {
  const { st, wrap } = concTracker()
  return {
    name: `BL-4／BL-5 ${name}`,
    profile: blProfile(v),
    args: { subtasks: BL_SUBS() },
    fakes: Object.fromEntries(BL_LABELS.map((l) => [l, wrap('impl')])),
    expect: (r) => {
      const errs = check(st, r)
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      const impl = r.labels.filter((l) => l.startsWith('Implement:'))
      if (impl.length !== 4 || new Set(impl).size !== 4) errs.push(`每個 Implement 各派 1 次：${impl.join(',')}`)
      return errs
    },
  }
}
export const BL_SCENARIOS = [
  {
    name: 'BL-1／BL-2 整合派工單：逐分支只編譯與受影響測試、全部合完跑一次完整驗證；verify 指令只出現 1 次、判不出時跑全部',
    expect: (r) => {
      const p = r.prompts['integrate:layer1'] || ''
      const errs = []
      if (!p.includes('每合一個分支只做編譯與受影響的測試，全部合完才跑一次完整驗證')) errs.push('整合派工單缺 AC-3 的句子')
      const n = (p.match(/rules\.md 專案規則的 verify 指令/g) || []).length
      if (n !== 1) errs.push(`「rules.md 專案規則的 verify 指令」應只出現 1 次（RUN_BRIEF 另有一句不計），實際 ${n}`)
      if (!p.includes('判不出時跑全部')) errs.push('缺「判不出時跑全部」')
      return errs
    },
  },
  {
    name: 'S-11 check_regex 吻合 → 整合派工單給 -m 標題寫法（build(<epic>): merge … into …），不含署名行',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), commit: { ...((p.conventions || {}).commit || {}), check_regex: '^build\\(.+\\): merge .+ into .+$' } } }),
    expect: (r) => {
      const p = r.prompts['integrate:layer1'] || ''
      const errs = []
      if (!/ -m '<標題>'/.test(p)) errs.push('缺 -m 寫法')
      if (!/- \S+：build\(.+\): merge \S+ into \S+/.test(p)) errs.push('缺各分支的標題')
      if (/Co-Authored-By/.test(p.split('各分支的標題')[1] || '')) errs.push('不該給署名行')
      return errs
    },
  },
  {
    name: 'S-12 check_regex 不吻合 → 整合派工單沒有 -m 寫法',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), commit: { ...((p.conventions || {}).commit || {}), check_regex: '^NEVER-MATCH$' } } }),
    expect: (r) => ((r.prompts['integrate:layer1'] || '').includes("-m '<標題>'") ? ['check_regex 不吻合時不該給 -m'] : []),
  },
  {
    name: 'S-5 integrate=merge 加吻合的 check_regex → 整合派工單含 git merge -m \'、各分支標題行、不含 --no-ff',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), integrate: 'merge' }, commit: { ...((p.conventions || {}).commit || {}), check_regex: '^build\\(.+\\): merge .+ into .+$' } } }),
    expect: (r) => {
      const p = r.prompts['integrate:layer1'] || ''
      const errs = []
      if (!p.includes("git merge -m '")) errs.push("缺 git merge -m '")
      if (!/- \S+：build\(.+\): merge \S+ into \S+/.test(p)) errs.push('缺各分支的標題行')
      if (p.includes('--no-ff -m')) errs.push('不該含 --no-ff -m')
      if (/git merge --no-ff -m/.test(p)) errs.push('不該含 git merge --no-ff -m')
      return errs
    },
  },
  blCase('沒設定 max_parallel_tasks → 同層 4 個一起派（最大同時數＝4）', undefined, (st) => (st.max === 4 ? [] : [`最大同時數應為 4：${st.max}`])),
  ...[[0, '0'], [2.5, '2.5'], ['2', "'2'"]].map(([v, n]) => blCase(`不合法值 ${n} → 最大同時數＝4`, v, (st) => (st.max === 4 ? [] : [`最大同時數應為 4：${st.max}`]))),
  blCase('設 2 → 最大同時數 ≤ 2、每個 Implement 各派 1 次', 2, (st) => (st.max >= 1 && st.max <= 2 ? [] : [`最大同時數應 ≤ 2：${st.max}`])),
  (() => {
    // BL-6：test_first=false、K=1 時，後補驗收測試（runTests，Tests phase）不受限；沒人依賴的兩個 test 子任務由 runTests 一起派
    const { st, wrap } = concTracker()
    const subs = [
      { id: 't1', title: '測一', kind: 'test', owns: ['tests/a.rs'], depends_on: [], acceptance: ['a'] },
      { id: 't2', title: '測二', kind: 'test', owns: ['tests/b.rs'], depends_on: [], acceptance: ['b'] },
    ]
    return {
      name: 'BL-6 設 1 → 後補驗收測試（runTests）不受限，仍同時派出',
      profile: blProfile(1),
      args: { subtasks: subs },
      fakes: { 'Tests:t1': wrap('tests'), 'Tests:t2': wrap('tests'), 'Red:t1': wrap('tests'), 'Red:t2': wrap('tests') },
      expect: (r) => (st.byPrefix.tests === 2 ? [] : [`runTests 不該被限制，最大同時數應為 2：${JSON.stringify(st.byPrefix)}；labels=${r.labels.join(',')}`]),
    }
  })(),
]

export const BG_SCENARIOS = [
  bgOffCase('沒寫 red_baseline', {}),
  bgOffCase('red_baseline=false', { red_baseline: false }),
  bgOffCase("red_baseline='true'（字串）", { red_baseline: 'true' }),
  bgOffCase('red_baseline=1（數字）', { red_baseline: 1 }),
  {
    name: 'BG-1 他人造成的紅不擋：基線 tests::t_red、B done → Implement 與整合派工單列出基線與「不新增紅」門檻、不 halted、B 在整合結果',
    profile: BG_ON, args: { subtasks: BG_SUBS() },
    fakes: { 'baseline:layer1': baseFake([red('tests::t_red'), red('tests::t_red')]) },
    expect: (r) => {
      const errs = []
      for (const l of ['Implement:a1', 'Implement:b1']) {
        const p = r.prompts[l] || ''
        if (!/- tests::t_red\n/.test(p)) errs.push(`${l} 沒列出基線 tests::t_red`)
        if (!/完成門檻改為「不新增紅」/.test(p)) errs.push(`${l} 沒有「不新增紅」門檻`)
      }
      if (!/基線）：tests::t_red；/.test(r.prompts['integrate:layer1'] || '')) errs.push('整合派工單沒列基線（去重後只有一項）')
      if (out(r).halted) errs.push(`不該 halted：${out(r).halt_reason}`)
      // 假回傳的 task_id 都是 x，改核對 B 的派工有結果、整合派工單列出兩個分支、沒有失敗
      if (!r.labels.includes('Implement:b1') || (out(r).layers || [[]])[0].filter((x) => x && x.status === 'done').length !== 2) errs.push(`B 要和 A 一起出現在這一層的結果：${r.labels.join(' → ')}`)
      if ((out(r).failures || []).length) errs.push(`不該有 failures：${JSON.stringify(out(r).failures)}`)
      if (((r.prompts['integrate:layer1'] || '').match(/^- .*（[^）]*）$/gm) || []).length !== 2) errs.push('整合派工單應列出 A、B 兩個分支')
      return errs
    },
  },
  {
    name: 'BG-2 新增紅照擋：B 回 blocked → halted，派工單明寫「基線以外的紅」照擋',
    profile: BG_ON, args: { subtasks: BG_SUBS() },
    fakes: { 'baseline:layer1': baseFake([red('tests::t_red')]), 'Implement:b1': { status: 'blocked', summary: '新增的測試紅' }, 'Implement:b1#2': { status: 'blocked', summary: '新增的測試紅' }, 'Implement:b1#3': { status: 'blocked', summary: '新增的測試紅' } },
    expect: (r) => {
      const errs = []
      if (!out(r).halted) errs.push('B blocked 要 halted')
      if (!/基線以外的紅\）照常擋/.test(r.prompts['Implement:a1'] || '')) errs.push('派工單沒有寫「基線以外的紅」照擋')
      return errs
    },
  },
  bgFail('缺件（THROW）', 'THROW'),
  bgFail('缺件（null）', NONE),
  bgFail('status 不是 done', (b) => ({ ...b, status: 'blocked', payload: { ...b.payload, tests: [red('tests::t_red')] } })),
  bgFail('payload.tests 不是陣列', (b) => ({ ...b, status: 'done', payload: { ...b.payload, tests: 'tests::t_red' } })),
  bgFail('格式不合（result 不是 fail）', baseFake([{ command: 'tests::t_red', result: 'pass' }])),
  bgFail('格式不合（沒有 command）', baseFake([{ result: 'fail' }])),
  bgFail('含「非測試：」', baseFake([red('tests::t_red'), red('非測試：建置警告')])),
  bgFail('超過 200 項', baseFake(Array.from({ length: 201 }, (_, i) => red(`tests::t_${i}`)))),
  {
    name: 'BG-4 基線看得到：基線排序列出、要求紀錄列出兩種紅、回傳 baselines: [{layer, tests}]',
    profile: BG_ON, args: { subtasks: BG_SUBS() },
    fakes: { 'baseline:layer1': baseFake([red('tests::z'), red('tests::a')]) },
    expect: (r) => {
      const errs = []
      const p = r.prompts['Implement:a1'] || ''
      if (!/- tests::a\n- tests::z\n/.test(p)) errs.push('Implement 派工單的基線要排序列出')
      if (!/遇到的基線內的紅、基線以外的紅（沒有就寫無）/.test(p)) errs.push('Implement 派工單沒要求紀錄列出兩種紅')
      if (!/tests::a、tests::z/.test(r.prompts['integrate:layer1'] || '')) errs.push('整合派工單沒列基線')
      if (JSON.stringify(out(r).baselines) !== JSON.stringify([{ layer: 1, tests: ['tests::a', 'tests::z'] }])) errs.push(`baselines 不對：${JSON.stringify(out(r).baselines)}`)
      return errs
    },
  },
  {
    name: 'BG-4 空基線（取到但全綠）：派工單與關閉時逐字相同、回傳沒有 baselines 鍵',
    profile: BG_ON, args: { subtasks: BG_SUBS() }, fakes: { 'baseline:layer1': baseFake([]) },
    expect: (r) => { const errs = sameAsOff(r); if ('baselines' in out(r)) errs.push('不該有 baselines 鍵'); return errs },
  },
  {
    name: 'BG-5 與 expected_red 並存：預期紅段落逐字不變，基線另以獨立一句接在後面',
    profile: BG_ON,
    args: { subtasks: [
      { id: 'a1', title: '後端', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['pytest a'] },
      { id: 'a2', title: '前端', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['a1'], acceptance: ['vitest b'], expected_red: ['截圖比對 shell.png'] },
    ] },
    fakes: { 'baseline:layer1': baseFake([red('tests::t_red')]), 'baseline:layer2': baseFake([red('tests::t_red')]) },
    expect: (r) => {
      const errs = []
      const reds = '下列檢查預期要等後面的子任務才會綠，現在紅了不算失敗、不要為它回 needs_decision（在執行紀錄列出實際紅了哪幾項）；其他的紅照常回報：\n- 截圖比對 shell.png（等子任務 a2）\n'
      const sentence = '另外，整合分支開工前已經紅的測試（基線）：tests::t_red；它們現在還紅不算整合失敗，其他的紅照常回報。\n'
      if (!(r.prompts['integrate:layer1'] || '').includes(reds + sentence)) errs.push('預期紅段落後面要直接接基線那一句')
      if ((r.prompts['integrate:layer2'] || '').includes('下列檢查預期')) errs.push('a2 合進來後不該再列預期紅')
      return errs
    },
  },
  {
    name: 'BG-6 early test：test_first=false 且 code 依賴 test → Tests:t0 先於 Implement:t1，整合在前，最後不重複派',
    profile: bgProfile({ test_first: false }), allowHardcodedTestFirst: true, args: { subtasks: SAMPLE_SUBTASKS() },
    expect: (r) => {
      const errs = []
      const at = (l) => r.labels.indexOf(l)
      if (!(at('Tests:t0') >= 0 && at('Tests:t0') < at('integrate:layer1') && at('integrate:layer1') < at('Implement:t1'))) errs.push(`順序不對：${r.labels.join(' → ')}`)
      if (r.labels.filter((l) => l === 'Tests:t0').length !== 1) errs.push('Tests:t0 不該重複派')
      if (r.labels.includes('integrate:tests')) errs.push('沒有 late test，不該有最後的 Tests 整合')
      if (out(r).halted) errs.push(`不該 halted：${out(r).halt_reason}`)
      return errs
    },
  },
  (() => {
    // T4：late test 之間的相依（t4 依 t2、t3）：runTests 依彼此的相依分層，t2、t3 同層同時派，整合後才派 t4。
    // 不覆寫 test_first（smoke_init 用整份乾跑的 phases 檢查開關）：讀內嵌 profile 決定階段名是 Red 還是 Tests
    const lateSubs = () => [
      { id: 't1', title: '實作', kind: 'code', owns: ['src/a.rs'], depends_on: [], acceptance: ['a'] },
      { id: 't2', title: '測二', kind: 'test', owns: ['tests/b.rs'], depends_on: [], acceptance: ['b'] },
      { id: 't3', title: '測三', kind: 'test', owns: ['tests/c.rs'], depends_on: [], acceptance: ['c'] },
      { id: 't4', title: '測四', kind: 'test', owns: ['tests/d.rs'], depends_on: ['t2', 't3'], acceptance: ['d'] },
    ]
    const tracker = concTracker()
    const tf = readTestFirst()
    const ph = () => (tf.seen.tf ? 'Red' : 'Tests')
    return {
      name: 'late test 相依分層：t4 依 t2、t3 → t2、t3 同時派，整合後才派 t4',
      profile: tf.profile, args: { subtasks: lateSubs() },
      fakes: { 'Tests:t2': tracker.wrap('late'), 'Tests:t3': tracker.wrap('late'), 'Red:t2': tracker.wrap('late'), 'Red:t3': tracker.wrap('late') },
      expect: (r) => {
        const errs = []
        const at = (l) => r.labels.indexOf(l)
        const P = ph()
        const i2 = at(`${P}:t2`), i3 = at(`${P}:t3`), i4 = at(`${P}:t4`), g1 = at(`integrate:${P === 'Red' ? 'red' : 'tests'}`)
        if (!(i2 >= 0 && i3 >= 0 && i4 >= 0 && g1 >= 0)) return [`缺派工：${r.labels.join(' → ')}`]
        if (!(Math.max(i2, i3) < g1 && g1 < i4)) errs.push(`${P}:t4 要在 t2、t3 那一層整合之後才派：${r.labels.join(' → ')}`)
        if (tracker.st.byPrefix.late !== 2) errs.push(`t2、t3 應同時派（最大同時數 2）：${JSON.stringify(tracker.st.byPrefix)}`)
        if (out(r).halted) errs.push(`不該 halted：${out(r).halt_reason}`)
        return errs
      },
    }
  })(),
  (() => {
    const tf = readTestFirst()
    return {
      name: 'late test 相依分層缺件：t2 沒交件 → halted，t4 沒有派出',
      profile: tf.profile,
      args: { subtasks: [
        { id: 't1', title: '實作', kind: 'code', owns: ['src/a.rs'], depends_on: [], acceptance: ['a'] },
        { id: 't2', title: '測二', kind: 'test', owns: ['tests/b.rs'], depends_on: [], acceptance: ['b'] },
        { id: 't3', title: '測三', kind: 'test', owns: ['tests/c.rs'], depends_on: [], acceptance: ['c'] },
        { id: 't4', title: '測四', kind: 'test', owns: ['tests/d.rs'], depends_on: ['t2', 't3'], acceptance: ['d'] },
      ] },
      fakes: { 'Tests:t2': NONE, 'Red:t2': NONE },
      expect: (r) => {
        const errs = []
        if (out(r).halted !== true) errs.push('t2 缺件要 halted: true')
        if (r.labels.includes('Tests:t4') || r.labels.includes('Red:t4')) errs.push(`t4 不該派出：${r.labels.join(' → ')}`)
        return errs
      },
    }
  })(),
  // 「沒有 code 依賴 test 時順序與 label 不變」由既有情境涵蓋；這裡不再加 test_first=false 的情境（smoke_init 用整份乾跑經過的 phases 檢查預設 profile 沒有走 Tests）
]

// ---- fix-build-integrate（AC-8 續跑提示、AC-9(b)(c)(d) 預期內的紅）----
// A（第 1 層）與 B（第 2 層，依賴 A）；expected_red 寫在哪個子任務，整合派工單就只在那個子任務還沒合進來時列出
const FI_RED = 'make check-derived'
const fiSubs = (aRed, bRed) => [
  { id: 't1', title: '後端', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['pytest a'], ...(aRed ? { expected_red: aRed } : {}) },
  { id: 't2', title: '前端', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['t1'], acceptance: ['vitest b'], ...(bRed ? { expected_red: bRed } : {}) },
]
export const FI_SCENARIOS = [
  {
    // AC-9(b)：紅燈寫在負責修的 B（第 2 層）→ 第 1 層整合派工單列出「（等子任務 t2）」，第 2 層不列
    name: 'fix-build-integrate 預期內的紅：寫在負責修的子任務 → 第 1 層列出（等子任務 t2），第 2 層不列',
    args: { subtasks: fiSubs(undefined, [FI_RED]) },
    expect: (r) => {
      const errs = []
      const l1 = r.prompts['integrate:layer1'] || ''
      const l2 = r.prompts['integrate:layer2'] || ''
      if (!l1.includes(`${FI_RED}（等子任務 t2）`)) errs.push('第 1 層整合派工單要列出「（等子任務 t2）」')
      if (l2.includes(FI_RED)) errs.push('第 2 層（t2 已合進來）不該再列預期內的紅')
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    // AC-9(c)：紅燈只寫在造成它的 A（第 1 層）→ 第 1 層派工單不列（行為不變，回歸）
    name: 'fix-build-integrate 預期內的紅：只寫在造成者 → 第 1 層不列（行為不變）',
    args: { subtasks: fiSubs([FI_RED], undefined) },
    expect: (r) => {
      const errs = []
      const l1 = r.prompts['integrate:layer1'] || ''
      if (l1.includes(`${FI_RED}（等子任務`)) errs.push('造成者那一層不該列出預期內的紅')
      if (/預期要等後面的子任務才會綠/.test(l1)) errs.push('沒有可列的項目，不該出現預期紅段落')
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    // AC-9(d)：沒有任何 expected_red → 整合派工單沒有「預期要等後面的子任務」那段字（回歸）
    name: 'fix-build-integrate 預期內的紅：沒有任何 expected_red → 整合派工單沒有預期紅段落',
    args: { subtasks: fiSubs(undefined, undefined) },
    expect: (r) => (Object.entries(r.prompts).some(([l, v]) => l.startsWith('integrate:') && /預期要等後面的子任務才會綠/.test(v)) ? ['沒有 expected_red 的整合派工單不該出現預期紅段落'] : []),
  },
  {
    // AC-8(a)：整合回 needs_decision → halted；續跑提示要說明 awf next --retry 會自動算已整合
    name: 'fix-build-integrate 續跑：halt 的 next 提示自動算已整合',
    args: { subtasks: fiSubs(undefined, undefined) },
    fakes: { 'integrate:layer1': { status: 'needs_decision', summary: '整合衝突，交人' } },
    expect: (r) => {
      const o = out(r)
      const errs = []
      if (!o.halted) errs.push('整合回 needs_decision 要 halted')
      if (!/自動算已整合/.test(o.next || '')) errs.push(`halt 的 next 要提示自動算已整合：${JSON.stringify(o.next)}`)
      return errs
    },
  },
]

// ---- ci-tiers 的 build 檢查點（TS-10、AC-2.4）：unit_cmds 有值時 implementer 與 integrator 各一個檢查點 ----
const TIER_SUBS = () => [{ id: 'u1', title: '後端', kind: 'code', owns: ['crates/a/src/lib.rs'], depends_on: [], acceptance: ['測 a'] }]
const TIER_CMD = 'cargo nextest run -p a -- lib'
const tierDone = (b) => ({ ...b, status: 'done' })
const tierInt = (uc) => (b) => ({ ...b, status: 'done', payload: { ...b.payload, ...(uc === undefined ? {} : { unit_check: uc }) } })
const tierPrompts = (r) => Object.entries(r.prompts).filter(([l]) => l.startsWith('Implement:') || l.startsWith('integrate:'))
export const TIER_SCENARIOS = [
  {
    name: '分層檢查點：兩點都全過 → implementer 與整合派工單都帶指令、不 halted',
    args: { subtasks: TIER_SUBS(), unit_cmds: { u1: TIER_CMD } },
    fakes: { 'Implement:u1': tierDone, 'integrate:layer1': tierInt({ command: TIER_CMD, exit: 0 }) },
    expect: (r) => {
      const impl = r.prompts['Implement:u1'] || ''
      const integ = r.prompts['integrate:layer1'] || ''
      return [
        ...(impl.includes(TIER_CMD) && /沒全過不 commit/.test(impl) ? [] : ['implementer 派工單要有單元指令與「沒全過不 commit」']),
        ...(/標層級/.test(impl) ? [] : ['implementer 派工單要有「寫測試時標層級」']),
        ...(integ.includes(TIER_CMD) && /unit_check/.test(integ) ? [] : ['整合派工單要有單元指令與 unit_check 回報要求']),
        ...(out(r).halted ? [`不該 halted：${out(r).halt_reason}`] : []),
        ...(out(r).failures && out(r).failures.length === 0 && (out(r).integrations || []).length === 1 ? [] : ['整合應該完成且沒有 failures']),
      ]
    },
  },
  {
    name: '分層檢查點：實作後單元測試失敗 → implementer 回報未 commit（needs_decision），整合不開始、halted',
    args: { subtasks: TIER_SUBS(), unit_cmds: { u1: TIER_CMD } },
    fakes: { 'Implement:u1': (b) => ({ ...b, status: 'needs_decision', summary: `單元測試沒過，未 commit：${TIER_CMD}` }) },
    expect: (r) => [
      ...(r.labels.some((l) => l.startsWith('integrate:')) ? [`實作沒過不該開始整合：${r.labels.join(',')}`] : []),
      ...(out(r).halted === true ? [] : ['要 halted']),
      ...((out(r).integrated || []).includes('u1') ? ['u1 不該算整合完成'] : []),
    ],
  },
  {
    name: '分層檢查點：實作後通過、整合後 unit_check exit 非 0 → halted 且不算整合完成',
    args: { subtasks: TIER_SUBS(), unit_cmds: { u1: TIER_CMD } },
    fakes: { 'Implement:u1': tierDone, 'integrate:layer1': tierInt({ command: TIER_CMD, exit: 101 }) },
    expect: (r) => [
      ...(out(r).halted === true && /單元測試檢查點沒過/.test(out(r).halt_reason || '') ? [] : [`要 halted 且說明檢查點沒過：${JSON.stringify(out(r).halt_reason)}`]),
      ...((out(r).integrated || []).includes('u1') ? ['u1 不該算整合完成'] : []),
      ...((out(r).remaining_subtasks || []).some((x) => x.id === 'u1') ? [] : ['u1 要留在 remaining_subtasks']),
      ...((out(r).failures || []).some((f) => f.result === 'unit_check_failed') ? [] : ['failures 要記 unit_check_failed']),
    ],
  },
  {
    name: '分層檢查點：整合後沒有 unit_check 回報 → halted（缺回報不當通過）',
    args: { subtasks: TIER_SUBS(), unit_cmds: { u1: TIER_CMD } },
    fakes: { 'Implement:u1': tierDone, 'integrate:layer1': tierInt(undefined) },
    expect: (r) => [
      ...(out(r).halted === true && /缺 unit_check 回報/.test(out(r).halt_reason || '') ? [] : [`要 halted 且說明缺回報：${JSON.stringify(out(r).halt_reason)}`]),
      ...((out(r).integrated || []).includes('u1') ? ['u1 不該算整合完成'] : []),
    ],
  },
  {
    name: '分層檢查點：unit_cmds 的指令含反引號 → 開工前 halted、不派工',
    args: { subtasks: TIER_SUBS(), unit_cmds: { u1: 'cargo test `x`' } },
    expect: (r) => [
      ...(out(r).halted === true && /unit_cmds/.test(out(r).halt_reason || '') ? [] : ['要 halted 並說明 unit_cmds']),
      ...(r.labels.length === 0 ? [] : [`不該派工：${r.labels.join(',')}`]),
    ],
  },
  {
    name: '分層檢查點：沒開分層（沒有 unit_cmds、或空物件）→ 派工單沒有分層文字、不 halted',
    args: { subtasks: TIER_SUBS(), unit_cmds: {} },
    expect: (r) => [
      ...tierPrompts(r).filter(([, p]) => /分層|unit_check/.test(p)).map(([l]) => `${l} 不該出現分層文字`),
      ...(tierPrompts(r).length ? [] : ['要有 Implement 與 integrate 派工單']),
      ...(out(r).halted ? [`不該 halted：${out(r).halt_reason}`] : []),
    ],
  },
  {
    name: '分層檢查點：unit_cmds 只列別的子任務 → 這個子任務的派工單沒有單元指令',
    args: { subtasks: TIER_SUBS(), unit_cmds: { zz: TIER_CMD } },
    expect: (r) => [
      ...((r.prompts['Implement:u1'] || '').includes(TIER_CMD) ? ['u1 的派工單不該有別人的指令'] : []),
      ...((r.prompts['integrate:layer1'] || '').includes(TIER_CMD) ? ['整合派工單不該有別人的指令'] : []),
    ],
  },
]

export default [
  // 波次（0.5）：同一波做完、合進整合分支才做下一波；波次裡面照相依分層。
  // 層數依專案 profile 的 test_first 寫死（BG-6：test_first=false 時 early test t0 另佔一層）：true＝3 層、false＝4 層，不放寬成「3 或 4」
  (() => {
    const tf = readTestFirst()
    return {
      name: '波次：t1 第 1 波、t2 與 t3 第 2 波 → t1 先做完並整合，才做 t2，再做 t3；回傳帶 waves；test_first=true 分 3 層、false 分 4 層',
      profile: tf.profile,
      args: { subtasks: SAMPLE_SUBTASKS().map((s) => ({ ...s, ...(s.id === 't1' ? { wave: 1 } : s.kind === 'code' ? { wave: 2 } : {}) })) },
      expect: (r) => {
        const errs = []
        const at = (l) => r.labels.indexOf(l)
        if (tf.seen.tf === null) return ['沒讀到 profile 的 test_first']
        if (out(r).halted) errs.push(`不該 halted：${out(r).halt_reason}`)
        const integ = r.labels.findIndex((l, k) => k > at('Implement:t1') && l.startsWith('integrate:'))
        if (!(at('Implement:t1') >= 0 && integ > at('Implement:t1') && integ < at('Implement:t2') && at('Implement:t2') < at('Implement:t3'))) errs.push(`順序不對：${r.labels.join(' → ')}`)
        if (JSON.stringify(out(r).waves) !== '[1,2]') errs.push(`回傳要帶 waves：${JSON.stringify(out(r).waves)}`)
        const layers = tf.seen.tf ? 3 : 4
        if ((out(r).layers || []).length !== layers) errs.push(`test_first=${tf.seen.tf} 應該分 ${layers} 層：${(out(r).layers || []).length}`)
        return errs
      },
    }
  })(),
  {
    name: '波次：wave_pause 開啟時第 1 波做完停下交人，回傳 remaining_subtasks 與 integrated 供續跑',
    profile: { parallelism: { wave_pause: true } },
    args: { subtasks: SAMPLE_SUBTASKS().map((s) => ({ ...s, ...(s.id === 't1' ? { wave: 1 } : s.kind === 'code' ? { wave: 2 } : {}) })) },
    expect: (r) => {
      const errs = []
      const o = out(r)
      const rem = (o.remaining_subtasks || []).map((s) => s.id)
      if (!o.halted || !o.wave_pause || o.wave_done !== 1 || !/第 1 波做完/.test(o.halt_reason || '')) errs.push(`第 1 波做完要停下：${JSON.stringify({ halted: o.halted, wave_done: o.wave_done, why: o.halt_reason })}`)
      if (r.labels.includes('Implement:t2') || r.labels.includes('Implement:t3')) errs.push(`第 2 波不該開工：${r.labels.join(' → ')}`)
      if (!rem.includes('t2') || !rem.includes('t3') || rem.includes('t1') || !(o.integrated || []).includes('t1')) errs.push(`續跑資料不對：remaining=${rem}、integrated=${o.integrated}`)
      if ((o.missing || []).length || (o.failures || []).length) errs.push(`這不是缺件，也沒有失敗：${JSON.stringify([o.missing, o.failures])}`)
      return errs
    },
  },
  {
    name: '波次：續跑只剩最後一波時一路做完，不再停',
    profile: { parallelism: { wave_pause: true } },
    args: { subtasks: SAMPLE_SUBTASKS().filter((s) => s.id === 't2' || s.id === 't3').map((s) => ({ ...s, wave: 2 })), integrated: ['t0', 't1'] },
    expect: (r) => (!out(r).halted && r.labels.includes('Implement:t2') && r.labels.includes('Implement:t3') && !r.labels.includes('Implement:t1') ? [] : [`續跑要做完剩下的波次：${JSON.stringify({ halted: out(r).halted, why: out(r).halt_reason, labels: r.labels })}`]),
  },
  {
    name: '波次：依賴比自己晚的波次 → 開工前停下，不派任何 agent',
    args: { subtasks: SAMPLE_SUBTASKS().map((s) => ({ ...s, ...(s.id === 't1' ? { wave: 2 } : s.id === 't3' ? { wave: 1 } : {}) })) },
    expect: (r) => (out(r).halted && /比自己晚的波次/.test(out(r).halt_reason || '') && (out(r).bad_waves || []).length === 1 && r.calls.length === 0 ? [] : [`要開工前停下：${JSON.stringify({ why: out(r).halt_reason, bad: out(r).bad_waves, calls: r.calls.length })}`]),
  },
  {
    // 執行核心（0.5）：子任務的 complexity 是建議的模型等級，trace 每筆都有 model 與 tier
    name: '執行核心：子任務標 complexity=strong 時 implementer 用 strong，其他照預設；trace 都有 tier',
    profile: { models: { mode: 'auto', tiers: { light: 'haiku', standard: 'sonnet', strong: 'opus' }, defaults: { '*': 'standard' }, floors: {} } },
    args: { subtasks: SAMPLE_SUBTASKS().map((s) => (s.id === 't1' ? { ...s, complexity: 'strong', complexity_reason: '跨模組' } : s)) },
    expect: (r) => {
      const errs = []
      const tr = out(r).trace || []
      const of = (label) => tr.find((t) => t.label === label) || {}
      if (of('Implement:t1').tier !== 'strong' || of('Implement:t1').model !== 'opus') errs.push(`t1 應該用 strong／opus：${JSON.stringify(of('Implement:t1'))}`)
      if (of('Implement:t2').tier !== 'standard' || of('Implement:t2').model !== 'sonnet') errs.push(`t2 應該用 standard／sonnet：${JSON.stringify(of('Implement:t2'))}`)
      if (tr.some((t) => !t.tier)) errs.push(`trace 有沒有 tier 的項目：${tr.filter((t) => !t.tier).map((t) => t.label).join('、')}`)
      if (!r.calls.some((c) => c.label === 'Implement:t1' && c.model === 'opus')) errs.push('派 t1 的時候沒有帶 model=opus')
      return errs
    },
  },
  {
    // 修正迴圈只跑受影響的測試（stages.build.affected_tests_only）：開啟時只有第 2 次以後的派工單多一句；關閉（預設）時完全不出現
    name: '受影響的測試：開啟時修正迴圈的派工單多一句 awf kg impact，第一次的派工單沒有',
    profile: (p) => ({ stages: { ...(p.stages || {}), build: { ...((p.stages || {}).build || {}), affected_tests_only: true } } }),
    args: { base: 'origin/develop' },
    fakes: { 'Implement:t1': { status: 'blocked', summary: '測試沒過' } },
    expect: (r) => {
      const errs = []
      const first = r.prompts['Implement:t1'] || ''
      const fix = r.prompts['Implement:t1#2'] || ''
      if (!fix) errs.push(`blocked 之後要重派：${r.labels.join(' → ')}`)
      if (!/先用 awf kg impact --diff origin\/develop 算受影響的測試、只跑那些/.test(fix)) errs.push('修正的派工單要有 awf kg impact 那一句（帶 base）')
      if (/awf kg impact/.test(first)) errs.push('第一次的派工單不該有 awf kg impact')
      const others = Object.entries(r.prompts).filter(([k, v]) => k !== 'Implement:t1#2' && /awf kg impact/.test(v || '')).map(([k]) => k)
      if (others.length) errs.push(`只有修正迴圈的派工單該有：${others.join('、')}`)
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    name: '受影響的測試：沒開（預設）時修正迴圈的派工單沒有 awf kg impact',
    fakes: { 'Implement:t1': { status: 'blocked', summary: '測試沒過' } },
    expect: (r) => {
      const errs = []
      if (!r.prompts['Implement:t1#2']) errs.push(`blocked 之後要重派：${r.labels.join(' → ')}`)
      const hit = Object.entries(r.prompts).filter(([, v]) => /awf kg impact/.test(v || '')).map(([k]) => k)
      if (hit.length) errs.push(`沒開的時候不該出現：${hit.join('、')}`)
      return errs
    },
  },
  {
    // 走過中轉分支後 merge 退回 build：子任務分支要從中轉分支開、integrator 要合回中轉分支
    name: 'branch：args.branch 帶中轉分支',
    args: { branch: 'merge/demo-transit' },
    expect: (r) => {
      const errs = []
      const impl = r.prompts['Implement:t1'] || ''
      if (!/worktree add \S+ -b \S+ merge\/demo-transit/.test(impl)) errs.push('Implement 派工單的子任務分支沒有從 merge/demo-transit 開')
      const integ = r.prompts['integrate:layer1'] || ''
      if (!/merge --no-ff 進 merge\/demo-transit/.test(integ)) errs.push('integrator 沒有合回 merge/demo-transit')
      if (out(r).branch !== 'merge/demo-transit') errs.push(`回傳的 branch 應為 merge/demo-transit：${out(r).branch}`)
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    // 限制文件（profile 的 constraints）：有 paths 的只給擁有的路徑對得上的子任務；沒有 paths 的整段都帶（共同前綴）
    name: '限制文件：前端規範只發給前端子任務，整段適用的每張派工單都有',
    profile: { constraints: [
      { id: 'arch', file: 'ARCHITECTURE.md', note: '分層', stages: ['design', 'build'], trace: 'table' },
      { id: 'frontend', file: 'docs/fe.md', stages: ['build'], paths: ['apps/**'] },
      { id: 'backend', file: 'docs/be.md', stages: ['build'], paths: ['services/**'] },
      { id: 'review', file: 'REVIEW.md', stages: ['deliver'] },
    ] },
    expect: (r) => {
      const errs = []
      const be = r.prompts['Implement:t1'] || ''
      const fe = r.prompts['Implement:t2'] || ''
      if (!/\[backend\] docs\/be\.md/.test(be) || /\[frontend\]/.test(be)) errs.push('後端子任務要收到後端規範、不能收到前端規範')
      if (!/\[frontend\] docs\/fe\.md/.test(fe) || /\[backend\]/.test(fe)) errs.push('前端子任務要收到前端規範、不能收到後端規範')
      const all = Object.entries(r.prompts).filter(([, v]) => v)
      const noArch = all.filter(([, v]) => !/\[arch\] ARCHITECTURE\.md：分層（要對照）/.test(v)).map(([k]) => k)
      if (noArch.length) errs.push(`整段適用的限制每張派工單都要有：${noArch.join(',')}`)
      if (all.some(([, v]) => /\[review\]/.test(v))) errs.push('只套用到 deliver 的限制不該出現在 build')
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    // 子任務資料包（awf pack build）：派工單引用自己那一份；路徑不對的不採用
    name: '子任務資料包：派工單引用自己的資料包，路徑不對的不採用',
    args: { task_packs: { t1: '_runs/demo/build/t1/pack.md', t2: '_runs/demo/build/../../secrets/pack.md', t3: '_runs/demo/build/t1/pack.md' } },
    expect: (r) => {
      const errs = []
      const all = Object.entries(r.prompts).filter(([, v]) => v)
      const t1 = all.filter(([k]) => /:t1(#|$)/.test(k))
      if (!t1.length || t1.some(([, v]) => !/子任務資料包（開工先讀這份[^\n]*：_runs\/demo\/build\/t1\/pack\.md/.test(v))) errs.push('t1 的派工單要引用自己的資料包')
      if (all.some(([k, v]) => !/:t1(#|$)/.test(k) && /子任務資料包（開工先讀/.test(v))) errs.push('路徑含 .. 或不是自己那一份的資料包不該被引用')
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    name: '子任務資料包：spec_refs 對不到 spec 就停下，不派任何 agent',
    args: { spec_ref_errors: ['t1：spec.md#不存在的小節：spec.md 裡沒有這個標題'] },
    expect: (r) => {
      const errs = []
      if (!out(r).halted || !/spec_refs 對不到 spec/.test(out(r).halt_reason || '')) errs.push(`應該停下：${JSON.stringify(out(r).halt_reason)}`)
      if (Object.values(r.prompts).some((v) => v)) errs.push('停下前不該派工')
      if (!Array.isArray(out(r).trace)) errs.push('halted 也要帶 trace')
      return errs
    },
  },
  {
    // 預期內的紅：負責的子任務還沒合進來時，整合派工單列出來（不當成失敗）；合進來的那一層之後不再列
    name: '預期內的紅：等後面的子任務的檢查不算整合失敗，合進來之後照常擋',
    args: { subtasks: [
      { id: 't1', title: '後端', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['pytest a'] },
      { id: 't2', title: '換截圖', kind: 'code', owns: ['apps/web/a.tsx'], depends_on: ['t1'], acceptance: ['vitest a'], expected_red: ['截圖比對 shell.png'] },
    ] },
    expect: (r) => {
      const errs = []
      const l1 = r.prompts['integrate:layer1'] || ''
      const l2 = r.prompts['integrate:layer2'] || ''
      if (!/截圖比對 shell\.png（等子任務 t2）/.test(l1) || !/不算失敗/.test(l1)) errs.push('t2 還沒合進來時，layer1 的整合派工單要列出預期內的紅')
      if (/截圖比對 shell\.png/.test(l2)) errs.push('t2 合進來的那一層不能再把它當成預期內的紅')
      if (out(r).halted) errs.push(`不該中斷：${out(r).halt_reason}`)
      return errs
    },
  },
  {
    // profile 的 design 產出文件沒列 progress.md：build 不要求看它、更新它
    name: 'progress.md：profile 的產出文件沒列就不要求',
    // 只換 design 的產出文件，其餘照專案的 profile（不動 test_first：smoke_init 用乾跑經過的 phases 檢查它）
    profile: (p) => ({ stages: { ...(p.stages || {}), design: { ...((p.stages || {}).design || {}), artifacts: ['design.md', 'spec.md', 'plan.md'] } } }),
    expect: (r) => {
      const hit = Object.entries(r.prompts).filter(([, v]) => /progress\.md/.test(v || '')).map(([k]) => k)
      return hit.length ? [`這些派工單還在提 progress.md：${hit.join('、')}`] : []
    },
  },
  // 缺件：t2 沒交件。remaining_subtasks 依專案 profile 的 test_first 寫死（BG-6 的 early test 會改變 t1 所在的層）：
  // true＝t1 與 t2 同層、t1 已派過，remaining＝t2,t3；false＝t0 與 t2 同層、t1 沒派過，remaining＝t1,t2,t3
  (() => {
    const tf = readTestFirst()
    return {
      name: '缺件：實作子任務 t2 沒交件 → halted；remaining_subtasks 依 test_first 寫死（true＝t2,t3；false＝t1,t2,t3）',
      profile: tf.profile,
      fakes: { 'Implement:t2': NONE },
      expect: (r) => {
        const o = out(r)
        const errs = []
        if (tf.seen.tf === null) return ['沒讀到 profile 的 test_first']
        const t1Done = tf.seen.tf
        if (!o.halted) errs.push('子任務缺件卻沒有 halted')
        if (!(o.missing || []).some((l) => l.includes('t2'))) errs.push(`missing 沒列出 t2：${JSON.stringify(o.missing)}`)
        const rem = (o.remaining_subtasks || []).map((s) => s.id).sort()
        const want = (t1Done ? ['t2', 't3'] : ['t1', 't2', 't3']).join(',')
        if (rem.join(',') !== want) errs.push(`test_first=${tf.seen.tf} 時 remaining_subtasks 應是 ${want}：${rem.join(',')}`)
        if (r.labels.includes('Implement:t1') !== t1Done) errs.push(`Implement:t1 ${t1Done ? '應該' : '不該'}派過：${r.labels.join(' → ')}`)
        if (!/remaining_subtasks/.test(o.next || '')) errs.push(`next 沒說明怎麼續跑：${o.next}`)
        if (r.labels.some((l) => l === 'Implement:t3')) errs.push('缺件後不該進下一層')
        return errs
      },
    }
  })(),
  {
    name: '缺件：integrator 沒交件',
    fakes: { 'integrate:layer1': NONE },
    expect: (r) => {
      const o = out(r)
      const rem = (o.remaining_subtasks || []).map((s) => s.id)
      return o.halted && (o.missing || []).includes('integrate:layer1') && rem.includes('t1') && rem.includes('t2') ? [] : [`integrator 缺件應 halted 並把沒合進去的 t1、t2 留在 remaining：${JSON.stringify({ halted: o.halted, missing: o.missing, rem })}`]
    },
  },
  {
    // 相依指向清單外的子任務：一律停下，不派任何實作
    name: '相依指向不存在的子任務：halted',
    args: { subtasks: [{ id: 't2', title: '前端', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['tX'], acceptance: ['vitest b'] }] },
    expect: (r) => {
      const o = out(r)
      const errs = []
      if (!o.halted || !/tX/.test(o.halt_reason || '')) errs.push(`應 halted 並寫出 tX：${JSON.stringify({ halted: o.halted, why: o.halt_reason })}`)
      if (r.labels.some((l) => l.startsWith('Implement:'))) errs.push('停下前不該派實作')
      return errs
    },
  },
  {
    // 續跑：只傳 remaining_subtasks，已合進去的 t1 用 args.integrated 列出，t3 才排得進去
    name: '續跑：args.integrated 列出已合進去的子任務',
    args: { subtasks: [{ id: 't3', title: '整合畫面', kind: 'code', owns: ['apps/c.tsx'], depends_on: ['t1', 't2'], acceptance: ['e2e c'] }], integrated: ['t1', 't2'] },
    expect: (r) => {
      const o = out(r)
      const errs = []
      if (o.halted) errs.push(`不該中斷：${o.halt_reason}`)
      if (!r.labels.includes('Implement:t3')) errs.push(`沒有派 t3：${r.labels.join(',')}`)
      return errs
    },
  },
  {
    // B-6：依賴不屬於 Build 的子任務（research）：明確 halted，不是循環、不 throw，回傳續跑資訊
    name: '依賴不屬於 Build 的子任務：halted',
    args: { subtasks: [
      { id: 'r1', title: '調研', kind: 'research', owns: [], depends_on: [], acceptance: ['x'] },
      { id: 't2', title: '前端', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['r1'], acceptance: ['vitest b'] },
    ] },
    expect: (r) => {
      const o = out(r)
      const errs = []
      if (!o.halted || !/依賴不屬於 Build 的子任務/.test(o.halt_reason || '') || !/r1/.test(o.halt_reason || '')) errs.push(`應 halted 並寫出依賴不屬於 Build 的子任務 r1：${JSON.stringify({ halted: o.halted, why: o.halt_reason })}`)
      if (!Array.isArray(o.integrated) || !(o.remaining_subtasks || []).some((s) => s.id === 't2') || !o.branch || !o.next) errs.push(`回傳要帶 integrated、remaining_subtasks、branch、next：${JSON.stringify({ integrated: o.integrated, branch: o.branch, next: o.next })}`)
      if (r.labels.length) errs.push(`停下前不該派任何 agent：${r.labels.join(',')}`)
      return errs
    },
  },
  {
    // B-6：相依循環：halted（不 throw），回傳續跑資訊
    name: '相依循環：halted',
    args: { subtasks: [
      { id: 'c1', title: 'a', kind: 'code', owns: ['a.py'], depends_on: ['c2'], acceptance: ['x'] },
      { id: 'c2', title: 'b', kind: 'code', owns: ['b.py'], depends_on: ['c1'], acceptance: ['x'] },
    ] },
    expect: (r) => {
      const o = out(r)
      const errs = []
      if (!o.halted || !/循環/.test(o.halt_reason || '')) errs.push(`循環應 halted：${JSON.stringify({ halted: o.halted, why: o.halt_reason })}`)
      if (!Array.isArray(o.integrated) || (o.remaining_subtasks || []).length !== 2 || !o.branch || !o.next) errs.push(`回傳要帶 integrated、remaining_subtasks、branch、next：${JSON.stringify({ integrated: o.integrated, branch: o.branch, next: o.next })}`)
      if (r.labels.length) errs.push(`停下前不該派任何 agent：${r.labels.join(',')}`)
      return errs
    },
  },
  {
    // B-8：實作 agent throw：記成缺件、halted、留下續跑資訊
    name: '缺件：實作子任務 throw',
    fakes: { 'Implement:t2': 'THROW' },
    expect: (r) => {
      const o = out(r)
      const rem = (o.remaining_subtasks || []).map((s) => s.id)
      return o.halted && (o.missing || []).some((l) => l.includes('t2')) && rem.includes('t2') ? [] : [`實作 throw 要 halted、missing 列出 t2：${JSON.stringify({ halted: o.halted, missing: o.missing, rem })}`]
    },
  },
  // recipe：每個包含 build 的內建 recipe 一個情境；子任務種類要符合 build_kinds（docs 只有 doc、test-only 只有 test）
  ...recipeScenarios('build', (n) => ({
    args: n === 'bugfix' || n === 'hotfix' ? { subtasks: FIX_SUBTASKS() } : n === 'docs' ? { subtasks: [{ id: 't0', title: '改文件', kind: 'doc', owns: ['docs/a.md'], depends_on: [], acceptance: ['連結檢查通過'] }] } : n === 'test-only' ? { subtasks: SAMPLE_SUBTASKS('test') } : n === 'revert' ? { revert_commits: ['abc1234'] } : {},
    expect: n === 'revert'
      ? (r) => Object.entries(r.prompts).filter(([l]) => l.startsWith('Implement')).every(([, p]) => /git revert --no-commit abc1234，再 commit 一次（commit 訊息照 profile 的格式：/.test(p) && !/--no-edit/.test(p) && !/讓已合進整合分支的驗收測試轉綠/.test(p)) ? [] : ['revert 的實作派工單要只跑 git revert --no-commit abc1234，再照 profile 的格式 commit']
      : undefined,
  })),
  {
    name: 'recipe:docs 有 code 子任務',
    args: { recipe: 'docs' },
    expect: (r) => (r.out && r.out.halted && /kinds/.test(r.out.halt_reason || '') && !r.labels.length ? [] : [`docs 有 code 子任務要開工前 halted（kinds）：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason, labels: r.labels })}`]),
  },
  {
    name: 'recipe:test-only 有 code 子任務',
    args: { recipe: 'test-only' },
    expect: (r) => (r.out && r.out.halted && /kinds/.test(r.out.halt_reason || '') && !r.labels.length ? [] : [`test-only 有 code 子任務要開工前 halted（kinds）：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason, labels: r.labels })}`]),
  },
  {
    name: 'recipe:不認得的 modifier：halted',
    args: { recipe: 'bugfix', modifiers: ['nope'] },
    expect: (r) => (r.out && r.out.halted && /nope/.test(r.out.halt_reason || '') && !r.labels.length ? [] : [`不認得的 modifier 要 halted：${JSON.stringify(r.out && r.out.halt_reason)}`]),
  },
  {
    // 輪數（profile 的 limits.rounds.build_retry）：預設 2（最多派 3 次）；設 0 就不重做
    name: '可設定：limits.rounds.build_retry=0 → 子任務 blocked 不重做；預設重做到第 3 次',
    profile: (p) => ({ limits: { ...(p.limits || {}), rounds: { build_retry: 0 } } }),
    fakes: { 'Implement:t1': { status: 'blocked', summary: '卡住' } },
    expect: (r) => (r.labels.includes('Implement:t1') && !r.labels.includes('Implement:t1#2') ? [] : [`build_retry=0 不該重派：${r.labels.join(' → ')}`]),
  },
  {
    name: '可設定：沒設 limits.rounds 時 blocked 的子任務最多派 3 次（預設 2 次重做）',
    fakes: { 'Implement:t1': { status: 'blocked', summary: '卡住' }, 'Implement:t1#2': { status: 'blocked', summary: '卡住' }, 'Implement:t1#3': { status: 'blocked', summary: '卡住' } },
    expect: (r) => (r.labels.includes('Implement:t1#3') && !r.labels.includes('Implement:t1#4') ? [] : [`預設要派到第 3 次為止：${r.labels.join(' → ')}`]),
  },
  {
    // 子任務分支的命名（profile 的 conventions.branch.patterns.task）
    name: '分支樣式：conventions.branch.patterns.task → 子任務分支照樣式，worktree 目錄名不變',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), patterns: { task: '<prefix><epic>.task-<task>' } } } }),
    expect: (r) => (/worktree add [\w.-]+\/demo-999-sample--t1 -b \S*demo-999-sample\.task-t1 /.test(r.prompts['Implement:t1'] || '') && /branch=\S*demo-999-sample\.task-t1、/.test(r.prompts['Implement:t1'] || '') ? [] : [`子任務分支沒有照樣式：${(r.prompts['Implement:t1'] || '').match(/worktree add[^\n]*/)}`]),
  },
  {
    name: '分支樣式不合法（<epic> 後面接 /、沒有 <task>、有 ..）→ 照內建的 <epic>--<子任務>',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), patterns: { task: '<prefix><epic>/<task>' } } } }),
    expect: (r) => (/ -b \S*demo-999-sample--t1 /.test(r.prompts['Implement:t1'] || '') && /branch=\S*demo-999-sample--t1、/.test(r.prompts['Implement:t1'] || '') ? [] : [`不合法的樣式要退回內建：${(r.prompts['Implement:t1'] || '').match(/worktree add[^\n]*/)}`]),
  },
  {
    // 子任務分支的合併方式（profile 的 conventions.branch.integrate）：只有 merge --no-ff（預設）與 merge
    name: '合併方式：conventions.branch.integrate=merge → 整合的派工單寫 git merge（沒有 --no-ff）',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), integrate: 'merge' } } }),
    expect: (r) => (/依序把這些分支 git merge 進 /.test(r.prompts['integrate:layer1'] || '') && !/--no-ff/.test(r.prompts['integrate:layer1'] || '') ? [] : [`整合的派工單沒有照設定：${(r.prompts['integrate:layer1'] || '').match(/依序把這些分支[^（]*/)}`]),
  },
  {
    name: '合併方式：沒設定 → 整合的派工單照舊寫 git merge --no-ff',
    profile: (p) => { const c = { ...(p.conventions || {}) }; const b = { ...(c.branch || {}) }; delete b.integrate; return { conventions: { ...c, branch: b } } },
    expect: (r) => (/依序把這些分支 git merge --no-ff 進 /.test(r.prompts['integrate:layer1'] || '') ? [] : [`沒設定時要是 merge --no-ff：${(r.prompts['integrate:layer1'] || '').match(/依序把這些分支[^（]*/)}`]),
  },
  {
    name: '合併方式不合法（squash、rebase 會改寫子任務的 commit）→ 照 merge --no-ff',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), integrate: 'merge --squash' } } }),
    expect: (r) => (/依序把這些分支 git merge --no-ff 進 /.test(r.prompts['integrate:layer1'] || '') && !/squash/.test(r.prompts['integrate:layer1'] || '') ? [] : ['不合法的合併方式要退回 merge --no-ff']),
  },
  {
    // 限制對照的用語（profile 的 constraints_format）：派工單要 agent 寫的節名與判定詞，和 awf save-run 認的是同一份設定
    name: '限制對照的用語：constraints_format 設了英文的節名與判定詞 → 每張派工單的前綴照設定寫',
    profile: { constraints: [{ id: 'arch', file: 'ARCHITECTURE.md', stages: ['build'], trace: 'table' }], constraints_format: { heading: 'Constraint trace', verdicts: { ok: 'compliant', deviation: 'deviates', na: 'n/a' } } },
    expect: (r) => { const ps = Object.entries(r.prompts).filter(([, v]) => v); return [...(ps.length ? [] : ['沒有派出任何 agent']), ...ps.filter(([, v]) => !/在執行紀錄檔加〈Constraint trace〉一節，每個限制一列，格式固定：\| <id> \| compliant／deviates／n\/a \|/.test(v) || /符合／偏離／不適用/.test(v)).map(([k]) => `${k} 的前綴沒有照 constraints_format 寫`)] },
  },
  {
    name: '限制對照的用語：沒設定 → 前綴是內建的〈限制對照〉與「符合／偏離／不適用」',
    profile: { constraints: [{ id: 'arch', file: 'ARCHITECTURE.md', stages: ['build'], trace: 'table' }] },
    expect: (r) => Object.entries(r.prompts).filter(([, v]) => v && !/在執行紀錄檔加〈限制對照〉一節，每個限制一列，格式固定：\| <id> \| 符合／偏離／不適用 \|/.test(v)).map(([k]) => `${k} 的前綴應該是內建的用語`),
  },
  {
    name: '限制對照的用語不合法（判定詞含表格線、把內建的詞改成別的意思）→ 整份不採用，照內建的字',
    profile: { constraints: [{ id: 'arch', file: 'ARCHITECTURE.md', stages: ['build'], trace: 'table' }], constraints_format: { heading: 'Constraint trace', verdicts: { ok: '偏離', deviation: 'a|b' } } },
    expect: (r) => Object.entries(r.prompts).filter(([, v]) => v && (!/〈限制對照〉一節，每個限制一列，格式固定：\| <id> \| 符合／偏離／不適用 \|/.test(v) || /Constraint trace/.test(v))).map(([k]) => `${k} 的前綴應該退回內建的用語`),
  },
  ...kgScenarios(),
  ...decisionScenarios(),
  {
    // 合進整合分支有衝突怎麼辦（profile 的 conventions.branch.integrate_conflicts）
    name: '整合衝突：沒設定或不合法 → 整合的派工單照舊寫用中轉分支解',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), integrate_conflicts: 'rebase' } } }),
    expect: (r) => (/\n有衝突照目標 repo 的分支與合併規範用中轉分支解並分類。合完跑 /.test(r.prompts['integrate:layer1'] || '') ? [] : ['不合法的 integrate_conflicts 要退回中轉分支']),
  },
  {
    name: '整合衝突：integrate_conflicts=in-place → 直接在整合分支上解；=stop → 不解、交人',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), integrate_conflicts: 'in-place' } } }),
    expect: (r) => (/\n有衝突就在整合分支上直接解並分類（[^）]*）。合完跑 /.test(r.prompts['integrate:layer1'] || '') && !/中轉分支解/.test((r.prompts['integrate:layer1'] || '').split('## 派工單')[1] || '') ? [] : ['整合的派工單沒有照 integrate_conflicts=in-place']),
  },
  {
    name: '整合衝突：integrate_conflicts=stop → 整合的派工單寫中止合併、交人',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), branch: { ...((p.conventions || {}).branch || {}), integrate_conflicts: 'stop' } } }),
    expect: (r) => (/\n有衝突不要自己解：git merge --abort 還原後以 needs_decision 回報衝突的檔，交人處理。合完跑 /.test(r.prompts['integrate:layer1'] || '') ? [] : ['整合的派工單沒有照 integrate_conflicts=stop']),
  },
  // 提交前檢查（profile 的 conventions.pre_commit_check）：每次實作提交的派工單帶、其他派工單不帶
  {
    name: '提交前檢查：有設 → Implement 第 1 次與第 2 次的派工單都含指令，整合與驗證類派工單不含',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), pre_commit_check: 'cargo build --all-targets && cargo test' } }),
    fakes: { 'Implement:t1': { status: 'blocked', summary: '測試沒過' } },
    expect: (r) => {
      const errs = []
      for (const l of ['Implement:t1', 'Implement:t1#2']) {
        const p = r.prompts[l] || ''
        if (!p.includes('cargo build --all-targets && cargo test') || !p.includes('結束碼非 0') || !p.includes('needs_decision') || !p.includes('不要 commit')) errs.push(`${l} 的派工單要有提交前檢查`)
      }
      const hit = Object.entries(r.prompts).filter(([k, v]) => !k.startsWith('Implement:') && (v || '').includes('提交前檢查')).map(([k]) => k)
      if (hit.length) errs.push(`只有實作提交的派工單該有：${hit.join('、')}`)
      return errs
    },
  },
  {
    name: '提交前檢查：沒設或不合法 → 派工單沒有提交前檢查',
    expect: (r) => Object.entries(r.prompts).filter(([, v]) => (v || '').includes('提交前檢查')).map(([k]) => `${k} 不該出現提交前檢查`),
  },
  ...['', 'a\nb', 'a`b', ' a', 5].map((v) => ({
    name: `提交前檢查：不合法（${JSON.stringify(v)}）→ 派工單沒有提交前檢查`,
    profile: (p) => ({ conventions: { ...(p.conventions || {}), pre_commit_check: v } }),
    expect: (r) => Object.entries(r.prompts).filter(([, v2]) => (v2 || '').includes('提交前檢查')).map(([k]) => `${k} 不該出現提交前檢查`),
  })),
  {
    name: '提交前檢查：prompt_overrides 改寫缺 {cmd} → 退回內建文字，派工單仍含指令',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), pre_commit_check: 'cargo build --all-targets && cargo test' }, prompt_overrides: { 'fix.precommit': 'ACME-先跑檢查再提交' } }),
    expect: (r) => { const p = r.prompts['Implement:t1'] || ''; return p.includes('cargo build --all-targets && cargo test') && p.includes('結束碼非 0') && !p.includes('ACME-') ? [] : ['改寫缺 {cmd} 要退回內建文字'] },
  },
  ...[
    ['subtasks: [null]', { subtasks: [null] }, 'subtasks'],
    ['subtasks: [[]]', { subtasks: [[]] }, 'subtasks'],
    ['subtasks 元素缺 id', { subtasks: [{ title: 'x' }] }, 'subtasks'],
    ['subtasks 元素 id 是空白字串', { subtasks: [{ id: '  ' }] }, 'subtasks'],
    ['subtasks 元素 id 是 tab', { subtasks: [{ id: '\t' }] }, 'subtasks'],
    ['subtasks 元素 id 是數字', { subtasks: [{ id: 5 }] }, 'subtasks'],
    ['subtasks: 物件', { subtasks: { id: 'a' } }, 'subtasks'],
    ['subtasks: 字串', { subtasks: 'a' }, 'subtasks'],
  ].map(shapeCase),
  // 假值（0、""、false）的 subtasks：範本既有的必要參數檢查先擋（缺 args.subtasks，throw；工具端的 stage_args 會在這之前回 need_input）
  ...[0, '', false].map((v) => ({
    name: `參數形狀：subtasks: ${JSON.stringify(v)} → 沿用必要參數檢查，拒絕執行（缺 args.subtasks），不派工`,
    args: { subtasks: v },
    throws: /缺 args\.subtasks/,
    expect: (r) => (r.labels.length === 0 ? [] : [`不該派工：${r.labels.join(',')}`]),
  })),
  ...BG_SCENARIOS,
  ...BL_SCENARIOS,
  ...FI_SCENARIOS,
  ...TIER_SCENARIOS,
  {
    // DR-4：args.regen 為 true 只派一個 regen:baselines（dev-integrator），不做實作與整合
    name: '重錄基準：args.regen=true → 只有一個 regen:baselines 派工且 agentType 為 dev-integrator，回傳 regen: true',
    args: { regen: true, subtasks: SAMPLE_SUBTASKS() },
    expect: (r) => {
      const errs = []
      if (r.calls.length !== 1 || r.calls[0].label !== 'regen:baselines') errs.push(`只該派 regen:baselines：${r.calls.map((c) => c.label).join(' → ')}`)
      if (!/(^|:)dev-integrator$/.test((r.calls[0] || {}).agentType || '')) errs.push(`agentType 要是 dev-integrator：${(r.calls[0] || {}).agentType}`)
      if (out(r).regen !== true || out(r).stage !== 'build') errs.push(`回傳要帶 regen: true、stage build：${JSON.stringify({ regen: out(r).regen, stage: out(r).stage })}`)
      if (!/重錄衍生基準/.test(r.prompts['regen:baselines'] || '')) errs.push('派工單要有重錄基準的文字')
      return errs
    },
  },
  {
    name: '重錄基準：沒帶 regen（或 false）→ 不派 regen:baselines，既有流程不變',
    args: { regen: false },
    expect: (r) => (r.labels.includes('regen:baselines') || out(r).regen ? ['regen 不是 true 時不該重錄'] : []),
  },
  // 快速檢查（profile 的 conventions.quick_check）：每次實作的派工單帶、其他派工單不帶
  {
    name: '快速檢查：有設 → Implement 第 1 次與第 2 次的派工單都含指令、過了才跑、不取代驗收，整合與驗證類派工單不含',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), quick_check: 'cargo check --workspace --all-targets' } }),
    fakes: { 'Implement:t1': { status: 'blocked', summary: '測試沒過' } },
    expect: (r) => {
      const errs = []
      for (const l of ['Implement:t1', 'Implement:t1#2']) {
        const p = r.prompts[l] || ''
        if (!p.includes('cargo check --workspace --all-targets') || !p.includes('沒過就先修到過') || !p.includes('不取代驗收')) errs.push(`${l} 的派工單要有快速檢查`)
      }
      const hit = Object.entries(r.prompts).filter(([k, v]) => !k.startsWith('Implement:') && (v || '').includes('快速檢查')).map(([k]) => k)
      if (hit.length) errs.push(`只有實作的派工單該有：${hit.join('、')}`)
      return errs
    },
  },
  {
    name: '快速檢查：沒設 → 派工單沒有快速檢查',
    expect: (r) => Object.entries(r.prompts).filter(([, v]) => (v || '').includes('快速檢查')).map(([k]) => `${k} 不該出現快速檢查`),
  },
  ...['', 'a\nb', 'a`b', ' a', 5].map((v) => ({
    name: `快速檢查：不合法（${JSON.stringify(v)}）→ 派工單沒有快速檢查`,
    profile: (p) => ({ conventions: { ...(p.conventions || {}), quick_check: v } }),
    expect: (r) => Object.entries(r.prompts).filter(([, v2]) => (v2 || '').includes('快速檢查')).map(([k]) => `${k} 不該出現快速檢查`),
  })),
  {
    name: '快速檢查：與提交前檢查同設 → 快速檢查先於提交前檢查',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), quick_check: 'cargo check --workspace --all-targets', pre_commit_check: 'cargo build --all-targets && cargo test' } }),
    expect: (r) => { const p = r.prompts['Implement:t1'] || ''; const a = p.indexOf('快速檢查'); const c = p.indexOf('提交前檢查'); return a >= 0 && c >= 0 && a < c ? [] : ['快速檢查要出現在提交前檢查之前'] },
  },
  {
    name: '快速檢查：prompt_overrides 改寫缺 {cmd} → 退回內建文字，派工單仍含指令',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), quick_check: 'cargo check --workspace --all-targets' }, prompt_overrides: { 'fix.quickcheck': 'ACME-先跑快檢' } }),
    expect: (r) => { const p = r.prompts['Implement:t1'] || ''; return p.includes('cargo check --workspace --all-targets') && p.includes('不取代驗收') && !p.includes('ACME-') ? [] : ['改寫缺 {cmd} 要退回內建文字'] },
  },
  // ── OpenSpec：整合時把合進來的子任務在變更的 tasks.md 打勾；沒帶 openspec 時整合派工單沒有這一句 ──
  {
    name: 'OpenSpec：整合時在 tasks.md 打勾',
    args: { openspec: { dir: 'openspec/changes/demo-999-sample', change: 'demo-999-sample' } },
    expect: (r) => {
      const ints = Object.entries(r.prompts).filter(([l]) => l.startsWith('integrate:')).map(([, v]) => v)
      return [
        ...(ints.length && ints.every((v) => /changes\/demo-999-sample\/tasks\.md 把 .+ 的項目打勾/.test(v)) ? [] : ['整合派工單沒要求在 tasks.md 打勾']),
        ...(out(r).halted ? [`不該中斷：${out(r).halt_reason}`] : []),
      ]
    },
  },
  {
    name: 'OpenSpec：沒帶 openspec 時整合派工單沒有打勾那一句',
    expect: (r) => (Object.entries(r.prompts).some(([l, v]) => l.startsWith('integrate:') && /tasks\.md 把/.test(v)) ? ['沒帶 openspec 不該出現打勾'] : []),
  },
]
