// sdlc-design.js 的乾跑情境：走預設乾跑碰不到的分支。
import { ENV, SUB_PLANS, extScenario, recipeScenarios, kgScenarios, decisionScenarios, withFeature, roleScenarios, i18nScenarios } from './_helpers.mjs'

// spec-lint：基準（沒帶 spec_lint_gate）的 analyze 派工單與設計結果，給後面「逐字相同」的情境用（情境依序執行）
const LINT_BASE = { prompts: null, out: null }
const analyzeOf = (r) => Object.fromEntries(Object.entries(r.prompts).filter(([k]) => k.startsWith('analyze:')))
// authored 取自基準那次乾跑的設計結果（getter：情境執行當下才取值），讓兩邊的 analyze 輸入完全一樣
const authoredFromBase = () => ({ outline: LINT_BASE.out.outline, sub_plans: LINT_BASE.out.sub_plans, sub_designs: LINT_BASE.out.sub_designs, design: LINT_BASE.out.design })
const LINT_DESIGN = ENV({ epic: 'demo', subtasks: [{ id: 'l1', title: 'x', kind: 'code', owns: ['services/l.py'], depends_on: [], acceptance: ['x'] }] })({})
const LINT_FINDINGS = [{ kind: 'ac-structure', id: 'FL-9', msg: '驗收條件沒有結構' }]
const lintArgs = (extra) => ({ spec_lint_gate: true, authored: { design: LINT_DESIGN }, ...extra })
const lintSame = (name, lint) => ({
  name,
  langSafe: true,
  get args() { return { spec_lint_gate: true, authored: authoredFromBase(), spec_lint: lint } },
  expect: (r) => {
    const base = LINT_BASE.prompts
    const got = analyzeOf(r)
    const keys = Object.keys(base || {})
    return [
      ...(keys.length ? [] : ['基準沒有 analyze 派工單']),
      ...(r.out && r.out.halted ? [`不該 halted：${r.out.halt_reason}`] : []),
      ...(r.out && r.out.lint_pending ? ['lint 通過不該再暫停'] : []),
      ...(JSON.stringify(Object.keys(got).sort()) === JSON.stringify([...keys].sort()) ? [] : [`analyze label 和基準不同：${Object.keys(got).join(',')}`]),
      ...keys.filter((k) => got[k] !== base[k]).map((k) => `${k} 的派工單和沒有 spec-lint 時不是逐字相同`),
      ...(r.labels.some((l) => !l.startsWith('analyze:')) ? [`通過時只該派 analyze:*：${r.labels.join(',')}`] : []),
    ]
  },
})

export default [
    extScenario('ext:db2'),
    {
      name: 'profile 有系統設計方法',
      profile: { stages: { design: { artifacts: ['design.md', 'spec.md', 'plan.md'], requirement_style: 'x', guidance: 'x',
        system_design: { source: 'System Design Primer', steps: ['1 用例、限制與假設', '4 擴展與取捨'], feature_scope: '功能層要寫', system_scope: '系統層要寫', topics: ['CAP'] } } } },
      fakes: { design: (base, prompt) => { if (!/系統設計（SA／SD|System design \(SA\/SD/.test(prompt) || !/4 擴展與取捨/.test(prompt)) throw new Error('design 派工單沒帶系統設計方法'); return ENV(base.payload)(base) } },
      expect: (r) => (r.labels.includes('analyze:system-design') ? [] : [`沒有派出 system-design lens：${r.labels.join(',')}`]),
    },
    {
      // C2：有交付設定時，design 的派工單要求 design.md 留下交付文件需要的小節
      name: '交付文件：design 的派工單依型錄要求小節',
      args: { deliverables: { design_sections: [{ id: 'db-design', title: '資料庫設計文件', sections: ['資料設計'] }, { id: 'api-spec', title: 'API 規格書', sections: ['API 設計'] }] } },
      expect: (r) => {
        const all = Object.entries(r.prompts).filter(([k, v]) => v && !k.startsWith('ext:'))
        const bad = all.filter(([, v]) => !/交付文件：這個專案要交下列文件.*資料庫設計文件 →〈資料設計〉；API 規格書 →〈API 設計〉/.test(v)).map(([k]) => k)
        return [...(all.length ? [] : ['沒有任何派工']), ...(bad.length ? [`派工單沒帶出交付文件要的小節：${bad.join(',')}`] : [])]
      },
    },
    {
      name: '交付文件：沒有交付設定時派工單不變',
      expect: (r) => Object.values(r.prompts).some((v) => v && /交付文件：這個專案要交/.test(v)) ? ['沒有交付設定不該出現交付文件的要求'] : [],
    },
    {
      name: '限制文件：design 段的派工單帶出對得上的限制與對照表格式',
      profile: { constraints: [
        { id: 'arch', file: 'ARCHITECTURE.md', note: '分層與模組邊界', stages: ['design'], trace: 'table' },
        { id: 'frontend', file: 'docs/fe.md', stages: ['design', 'build'], paths: ['apps/**'] },
        { id: 'review', file: 'REVIEW.md', stages: ['deliver'] },
      ] },
      expect: (r) => {
        const all = Object.entries(r.prompts).filter(([, v]) => v)
        const bad = all.filter(([, v]) => !/\[arch\] ARCHITECTURE\.md：分層與模組邊界（要對照）/.test(v) || !/\[frontend\] docs\/fe\.md（只適用於碰到 apps\/\*\* 的部分）/.test(v) || !/符合／偏離／不適用/.test(v)).map(([k]) => k)
        return [
          ...(all.length ? [] : ['沒有任何派工']),
          ...(bad.length ? [`派工單沒帶出限制文件：${bad.join(',')}`] : []),
          ...(all.some(([, v]) => /\[review\]/.test(v)) ? ['只套用到 deliver 的限制不該出現在 design'] : []),
        ]
      },
    },
    {
      name: '拆成子計劃',
      fakes: {
        outline: ENV({ epic: 'demo', split: true, reason: '預估 12 個子任務', sub_plans: SUB_PLANS }),
        'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
        'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['@api'], acceptance: ['x'] }] }),
        consolidate: (base, prompt) => {
          if (!prompt.includes('"depends_on":["api-t1"]')) throw new Error('@api 相依沒有展開成 api-t1')
          return ENV({ epic: 'demo', subtasks: [
            { id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'], sub_plan: 'api' },
            { id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['api-t1'], acceptance: ['x'], sub_plan: 'ui' },
          ] })(base)
        },
      },
      expect: (r) => [
        ...(['subplan:api', 'subplan:ui', 'consolidate', 'analyze:sub-plans'].every((l) => r.labels.includes(l)) ? [] : [`沒有走完子計劃流程：${r.labels.join(',')}`]),
        ...(r.out && r.out.halted ? [`不該中斷：${r.out.halt_reason}`] : []),
      ],
    },
    {
      name: '子計劃範圍重疊要停下',
      fakes: { outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: [SUB_PLANS[0], { ...SUB_PLANS[1], owns: ['services/web/'] }] }) },
      expect: (r) => (r.out && r.out.halted && !r.labels.some((l) => l.startsWith('subplan:')) ? [] : ['範圍重疊卻沒有在平行規劃前停下']),
    },
    {
      name: '彙整掉了子任務要停下',
      fakes: {
        outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: SUB_PLANS }),
        'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
        'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: [], acceptance: ['x'] }] }),
        consolidate: ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
      },
      expect: (r) => (r.out && r.out.halted ? [] : ['彙整少了 ui-t1 卻沒有停下']),
    },
    {
      name: '缺件：design 沒交件',
      fakes: { design: () => null },
      expect: (r) => [
        ...(r.out && r.out.halted && /design/.test(r.out.halt_reason || '') && (r.out.missing || []).includes('design') ? [] : [`design 缺件要 halted：${JSON.stringify(r.out && { halted: r.out.halted, missing: r.out.missing })}`]),
        ...(r.labels.some((l) => l.startsWith('analyze:')) ? ['沒有設計不該派一致性檢查'] : []),
      ],
    },
    {
      name: '缺件：一致性檢查沒交件',
      fakes: { 'analyze:plan': () => null },
      expect: (r) => (r.out && r.out.halted && /analyze:plan/.test(r.out.halt_reason || '') ? [] : ['analyze:plan 缺件要 halted 並寫出 label']),
    },
    {
      name: '缺件：彙整沒交件',
      fakes: {
        outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: SUB_PLANS }),
        'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
        'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: [], acceptance: ['x'] }] }),
        consolidate: () => null,
      },
      expect: (r) => (r.out && r.out.halted && /consolidate/.test(r.out.halt_reason || '') ? [] : ['consolidate 缺件要 halted']),
    },
    {
      // AC-10：team agent 寫不到的檔不放進 owns，改列成人做的事項（拆工檢查用守門同一組判斷核對）
      name: 'owns 不放 team agent 寫不到的檔',
      expect: (r) => (/team agent 寫不到[\s\S]*人做的事項/.test(r.prompts.design || '') ? [] : ['design 派工單沒提醒 team agent 寫不到的檔要列成人做的事項']),
    },
    {
      name: 'profile 設 pr_size：第一輪就規劃拆 PR',
      profile: { conventions: { pr_size: { max_lines: 400, max_files: 20, scope: 'git diff --numstat' } } },
      expect: (r) => (/PR 大小[\s\S]*400 行[\s\S]*拆 PR/.test(r.prompts.design || '') ? [] : ['design 派工單沒帶 profile 的 PR 大小與拆 PR 規劃']),
    },
    {
      // B-7：@<子計劃> 查不到該子計劃：不能默默變成沒有相依
      name: '子計劃相依查不到要停下',
      fakes: {
        outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: SUB_PLANS }),
        'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'x', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
        'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'x', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['@nope'], acceptance: ['x'] }] }),
      },
      expect: (r) => (r.out && r.out.halted && /@nope/.test(r.out.halt_reason || '') && !r.labels.includes('consolidate') ? [] : [`@nope 查不到要在彙整前停下：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason })}`]),
    },
    {
      // B-7：@<子計劃> 指向的子計劃沒有子任務：展開後是空的
      name: '子計劃相依展開為空要停下',
      fakes: {
        outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: SUB_PLANS }),
        'subplan:api': ENV({ epic: 'demo', subtasks: [] }),
        'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'x', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['@api'], acceptance: ['x'] }] }),
      },
      expect: (r) => (r.out && r.out.halted && /@api/.test(r.out.halt_reason || '') && /空/.test(r.out.halt_reason || '') && !r.labels.includes('consolidate') ? [] : [`@api 展開為空要停下：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason })}`]),
    },
    {
      // B-7：@<子計劃> 指向自己所在的子計劃
      name: '子計劃相依指向自己要停下',
      fakes: {
        outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: SUB_PLANS }),
        'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'x', kind: 'code', owns: ['services/a.py'], depends_on: ['@api'], acceptance: ['x'] }] }),
        'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'x', kind: 'code', owns: ['apps/b.tsx'], depends_on: ['@api'], acceptance: ['x'] }] }),
      },
      expect: (r) => (r.out && r.out.halted && /指向自己/.test(r.out.halt_reason || '') && !r.labels.includes('consolidate') ? [] : [`@api 指向自己要停下：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason })}`]),
    },
    // recipe：design lens 取自 recipe.design_lenses；change（plan_mode=impact）要 delta spec 與 delta lens
    ...recipeScenarios('design', (n) => ({
      expect: (r) => {
        const e = []
        const want = { feature: ['coverage', 'plan', 'system-design'], change: ['coverage', 'plan', 'delta'], perf: ['coverage', 'plan', 'system-design'] }[n]
        const got = r.labels.filter((l) => l.startsWith('analyze:')).map((l) => l.slice(8)).sort()
        if (JSON.stringify(got) !== JSON.stringify([...want].sort())) e.push(`${n} 的 design lens 應為 ${want.join('、')}：${got.join('、')}`)
        if (n === 'change' && !/delta spec/.test(r.prompts.design || '')) e.push('change 的 spec 作者派工單要求寫 delta spec')
        if (n !== 'change' && /delta spec/.test(r.prompts.design || '')) e.push(`${n} 不該要求 delta spec`)
        return e
      },
    })),
    {
      name: 'recipe:bugfix+migration',
      args: { recipe: 'bugfix', modifiers: ['migration'] },
      expect: (r) => {
        const e = []
        if (r.out.halted) e.push(`不該 halted：${r.out.halt_reason}`)
        if (!r.labels.includes('analyze:rollback')) e.push(`migration 要派 rollback lens：${r.labels.join(',')}`)
        if (r.labels.includes('outline')) e.push('bugfix 的 split=false，不該派大綱')
        if (!/sdlc-build/.test(r.out.next || '') || /sdlc-design/.test(r.out.next || '')) e.push(`next 應指向 sdlc-build：${r.out.next}`)
        return e
      },
    },
  {
    // 知識圖：design 的資料包多一節「要改的檔現在連著的需求與測試」，spec-author 與 skeptic 的派工單都指到那一節
    name: '知識圖：args.kg＝true → 寫設計與檢查設計的派工單都指到資料包的〈要改的檔現在連著的需求與測試〉',
    args: { kg: true, pack: '/tmp/run/design/pack.md' },
    expect: (r) => {
      const want = /知識圖：\/tmp\/run\/design\/pack\.md 的〈知識圖：要改的檔現在連著的需求與測試〉/
      const need = ['design', ...r.labels.filter((l) => l.startsWith('analyze:'))]
      return [
        ...(r.labels.some((l) => l.startsWith('analyze:')) ? [] : ['沒有派出一致性檢查']),
        ...need.filter((l) => !want.test(r.prompts[l] || '')).map((l) => `${l} 的派工單沒有指到資料包的那一節`),
      ]
    },
  },
  {
    name: '知識圖：沒帶 kg → 派工單不提那一節',
    args: { pack: '/tmp/run/design/pack.md' },
    expect: (r) => Object.entries(r.prompts).filter(([, p]) => /要改的檔現在連著的需求與測試/.test(p)).map(([l]) => `${l} 的派工單不該提知識圖的那一節`),
  },
  {
    // lens 的定義（profile 的 lenses.design）：同名的換問法，新名稱讓 recipe 選用
    name: 'lens 定義：lenses.design 改寫 coverage、新增 data-privacy（recipe 選用）→ 照設定的問法派',
    profile: (p) => ({ lenses: { design: { coverage: { ask: '示範客戶 ACME 的 coverage 問法：每條驗收條件都對得到需求編號嗎？' }, 'data-privacy': { ask: '設計有沒有交代個資欄位的遮罩與保存期限？' } } }, ...withFeature(p, { design_lenses: ['coverage', 'plan', 'data-privacy'] }) }),
    expect: (r) => [
      ...(r.out && r.out.halted ? [`不該 halted：${r.out.halt_reason}`] : []),
      ...(/示範客戶 ACME 的 coverage 問法/.test(r.prompts['analyze:coverage'] || '') && !/intent 的每個期望結果都有 spec 驗收條件/.test(r.prompts['analyze:coverage'] || '') ? [] : ['coverage 應該換成 profile 的問法']),
      ...(/個資欄位的遮罩與保存期限/.test(r.prompts['analyze:data-privacy'] || '') ? [] : [`沒有派出自訂的 lens：${r.labels.join(',')}`]),
      ...(/plan 與子任務：每條驗收條件都有任務與測試/.test(r.prompts['analyze:plan'] || '') ? [] : ['沒改寫的 plan 要照內建的問法']),
    ],
  },
  {
    name: 'lens 定義不合法（ask 不是字串、名稱不合規則）→ 內建的照內建',
    profile: (p) => ({ lenses: { design: { coverage: { ask: 123 }, plan: '不是物件', 'Bad Name': { ask: 'x' } } }, ...withFeature(p, { design_lenses: ['coverage', 'plan'] }) }),
    expect: (r) => [
      ...(r.out && r.out.halted ? [`不該 halted：${r.out.halt_reason}`] : []),
      ...(/intent 的每個期望結果都有 spec 驗收條件/.test(r.prompts['analyze:coverage'] || '') && /plan 與子任務：每條驗收條件都有任務與測試/.test(r.prompts['analyze:plan'] || '') ? [] : ['不合法的定義要退回內建的問法']),
    ],
  },
  {
    // 變嚴：recipe 指到內建與 profile 都沒有定義的 lens，不能默默少查一項
    name: 'lens 定義：recipe 指到沒有定義的 lens（定義不合法也算沒有）→ halted，不派任何 agent',
    profile: (p) => ({ lenses: { design: { 'data-privacy': { ask: '' } } }, ...withFeature(p, { design_lenses: ['coverage', 'plan', 'data-privacy'] }) }),
    expect: (r) => [
      ...(r.out && r.out.halted && /不認得的 design lens：data-privacy/.test(r.out.halt_reason || '') ? [] : [`要 halted 並說明：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason })}`]),
      ...(r.calls.length ? [`不該派任何 agent：${r.labels.join(',')}`] : []),
    ],
  },
  ...roleScenarios('design.analyze', 'tpm-skeptic', /^analyze:/),
  ...kgScenarios(),
  ...decisionScenarios(),
  ...i18nScenarios('design'),
  {
    // 「契約不夠用就回報、不自己設計新端點」是 contract-first 的做法：範本不寫，由 profile 的 stages.design.guidance 帶（內建 default profile 有這一句）
    name: '做法不寫死：profile 的 guidance 沒有契約那一句 → 設計的派工單不出現；guidance 有寫 → 照 guidance 出現',
    profile: { stages: { design: { artifacts: ['spec.md', 'plan.md'], requirement_style: 'x', guidance: '示範客戶 ACME：沒有契約檔，介面直接寫在 spec。' } } },
    expect: (r) => { const p = r.prompts.design || ''; return !/不自己設計新端點/.test(p) && /- profile 的指引：示範客戶 ACME：沒有契約檔，介面直接寫在 spec。\n/.test(p) ? [] : ['契約那一句不該由範本寫死'] },
  },
  {
    name: 'spec-lint 基準：沒有 spec_lint_gate（供逐字比對）',
    langSafe: true,
    expect: (r) => { LINT_BASE.prompts = analyzeOf(r); LINT_BASE.out = r.out; return r.out && !r.out.lint_pending && Object.keys(LINT_BASE.prompts).length ? [] : ['沒有 spec_lint_gate 時不該暫停、要派 analyze'] },
  },
  {
    name: 'spec-lint 暫停',
    args: { spec_lint_gate: true },
    expect: (r) => [
      ...(r.out && r.out.lint_pending === true && r.out.halted === false ? [] : [`要回 lint_pending: true：${JSON.stringify(r.out && { halted: r.out.halted, lint_pending: r.out.lint_pending })}`]),
      ...(r.labels.some((l) => l.startsWith('analyze:')) ? [`暫停時不該有 analyze:：${r.labels.join(',')}`] : []),
      ...(r.out && r.out.design && r.out.subtasks ? [] : ['暫停要帶 design 與 subtasks 給 lint']),
    ],
  },
  {
    name: 'spec-lint 沒過',
    args: lintArgs({ spec_lint: { code: 1, structured: true, findings: LINT_FINDINGS, text: 'FL-9 沒過' } }),
    fakes: { 'revise:lint': ENV({ epic: 'demo', subtasks: LINT_DESIGN.payload.subtasks }) },
    expect: (r) => [
      ...(r.labels.length === 1 && r.labels[0] === 'revise:lint' ? [] : [`只該派一個 revise:lint：${r.labels.join(',')}`]),
      ...(r.labels.some((l) => l.startsWith('analyze:')) ? ['沒過不該派 analyze:'] : []),
      ...(r.calls.every((c) => /dev-spec-author$/.test(c.agentType)) ? [] : ['revise:lint 要派 dev-spec-author']),
      ...(r.out && r.out.lint_pending === true && r.out.lint_round === 1 ? [] : [`要回 lint_pending: true、lint_round: 1：${JSON.stringify(r.out && { p: r.out.lint_pending, n: r.out.lint_round, h: r.out.halt_reason })}`]),
      ...(/FL-9/.test(r.prompts['revise:lint'] || '') ? [] : ['revise:lint 派工單沒帶 lint 發現']),
    ],
  },
  {
    name: 'spec-lint 輪數上限',
    args: lintArgs({ lint_round: 4, spec_lint: { code: 1, findings: LINT_FINDINGS } }),
    expect: (r) => [
      ...(r.out && r.out.halted === true && /FL-9/.test(r.out.halt_reason || '') ? [] : [`輪數超過 3 要 halted 並列 id：${JSON.stringify(r.out && { h: r.out.halted, why: r.out.halt_reason })}`]),
      ...(r.calls.length ? [`不該再派 agent：${r.labels.join(',')}`] : []),
    ],
  },
  lintSame('spec-lint 通過：analyze 派工單逐字相同', { code: 0, structured: false }),
  lintSame('spec-lint 通過（structured: true）：analyze 派工單逐字相同', { code: 0, structured: true }),
  // ── OpenSpec：awf next 帶 openspec 時，spec 作者寫變更的差異檔、子任務用穩定 id；沒帶時派工單逐字不變（預設乾跑） ──
  {
    name: 'OpenSpec：design 派工單要求寫差異檔與穩定 id',
    args: { openspec: { dir: 'openspec/changes/demo-999-sample', change: 'demo-999-sample' } },
    expect: (r) => {
      const d = r.prompts.design || ''
      return [
        ...(/openspec\/changes\/demo-999-sample\/specs\/<能力>\/spec\.md/.test(d) ? [] : ['design 派工單沒指到變更的差異檔']),
        ...(/awf spec validate --root \S+\/openspec --change demo-999-sample/.test(d) ? [] : ['design 派工單沒帶 awf spec validate']),
        ...(/openspec\/changes\/demo-999-sample\/design\.md/.test(d) && /openspec\/changes\/demo-999-sample\/tasks\.md/.test(d) ? [] : ['design 派工單沒要求變更的 design.md 與 tasks.md']),
        ...(/對到的穩定 id/.test(d) ? [] : ['design 派工單沒要求 spec 的驗收條件註明穩定 id']),
        ...(/描述句一定要含 SHALL 或 MUST/.test(d) && /openspec validate demo-999-sample --strict/.test(d) ? [] : ['design 派工單沒要求 SHALL／MUST 與嚴格驗證']),
        ...(/awf spec status --root/.test(d) && /不要為登記發問/.test(d) && !/awf spec ids/.test(d) ? [] : ['design 派工單要指到 awf spec status 查 id，並說明不用登記']),
      ]
    },
  },
  {
    name: 'OpenSpec：拆成子計劃時只有彙整那一步寫 design.md 與 tasks.md',
    args: { openspec: { dir: 'openspec/changes/demo-999-sample', change: 'demo-999-sample' } },
    fakes: {
      outline: ENV({ epic: 'demo', split: true, reason: '預估 12 個子任務', sub_plans: SUB_PLANS }),
      'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
      'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: [], acceptance: ['x'] }] }),
      consolidate: ENV({ epic: 'demo', subtasks: [
        { id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'], sub_plan: 'api' },
        { id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: [], acceptance: ['x'], sub_plan: 'ui' },
      ] }),
    },
    expect: (r) => {
      const docs = /changes\/demo-999-sample\/tasks\.md/
      return [
        ...(['subplan:api', 'subplan:ui'].some((l) => docs.test(r.prompts[l] || '')) ? ['子計劃不該寫變更的 design.md／tasks.md（平行寫會互相蓋掉）'] : []),
        ...(['subplan:api', 'subplan:ui'].every((l) => /specs\/<能力>\/spec\.md/.test(r.prompts[l] || '')) ? [] : ['子計劃要寫自己範圍的差異檔']),
        ...(docs.test(r.prompts.consolidate || '') ? [] : ['彙整那一步要寫變更的 design.md 與 tasks.md']),
        ...(r.out && r.out.halted ? [`不該中斷：${r.out.halt_reason}`] : []),
      ]
    },
  },
  {
    name: '問題範圍：design 派工單只讓需求面的決定上閘門',
    expect: (r) => (/什麼能問人：open_questions 只放需求面的決定/.test(r.prompts.design || '') ? [] : ['design 派工單沒交代什麼能問人']),
  },
  {
    name: '拆工規則：單一規劃與子計劃規劃的派工單各含「由 dev-integrator 重錄」一次',
    expect: (r) => {
      const n = (s) => (String(s || '').match(/由 dev-integrator 重錄/g) || []).length
      return n(r.prompts.design) === 1 ? [] : [`單一規劃的 design 派工單含句子 ${n(r.prompts.design)} 次，應為 1`]
    },
  },
  {
    name: '拆工規則：子計劃規劃的派工單各含「由 dev-integrator 重錄」一次',
    fakes: {
      outline: ENV({ epic: 'demo', split: true, reason: 'x', sub_plans: SUB_PLANS }),
      'subplan:api': ENV({ epic: 'demo', subtasks: [{ id: 'api-t1', title: 'a', kind: 'code', owns: ['services/a.py'], depends_on: [], acceptance: ['x'] }] }),
      'subplan:ui': ENV({ epic: 'demo', subtasks: [{ id: 'ui-t1', title: 'b', kind: 'code', owns: ['apps/b.tsx'], depends_on: [], acceptance: ['x'] }] }),
    },
    expect: (r) => ['subplan:api', 'subplan:ui'].flatMap((l) => {
      const c = (String(r.prompts[l] || '').match(/由 dev-integrator 重錄/g) || []).length
      return c === 1 ? [] : [`${l} 派工單含句子 ${c} 次，應為 1`]
    }),
  },
  {
    name: '拆工規則含 expected_red 歸屬',
    expect: (r) => {
      const rule = r.strings['subtask.rules'].replace('{note}', '')
      return [
        ...(/負責修的那個子任務的 expected_red/.test(rule) ? [] : ['字串表的 subtask.rules 沒有 expected_red 歸屬規則']),
        ...((r.prompts.design || '').includes(rule) ? [] : ['design 派工單沒有 subtask.rules']),
      ]
    },
  },
]
