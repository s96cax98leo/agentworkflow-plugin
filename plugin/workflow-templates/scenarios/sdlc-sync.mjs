// sdlc-sync.js 的乾跑情境：走預設乾跑碰不到的分支。
import { SYNC_APPLY, SYNC_PLAN, TRANSIT, recipeScenarios, kgScenarios, decisionScenarios } from './_helpers.mjs'

// merge／rebase 留在原分支：head_branch 取派工單的 --branch（分支前綴依 init 設定，不寫死）
const ON_BRANCH = (sync) => (base, prompt) => SYNC_APPLY({ ...sync, head_branch: (String(prompt).match(/--branch (\S+)/) || [])[1] })(base)

export default [
    {
      // 主線分支（W14）：沒帶 base 時用專案的設定（守門設定的 base_remote／base_branch；預設 origin/main）。有設定的專案由 layout_e2e 測試核對實際的值
      name: '主線分支：沒帶 base → 派工單與工具指令用專案設定的 <remote>/<分支>',
      args: { base: undefined },
      fakes: { plan: SYNC_PLAN({ strategy: 'none', behind: 0, conflicts: [] }) },
      expect: (r) => (/--base [A-Za-z0-9._-]+\/[A-Za-z0-9._\/-]+/.test(r.prompts.plan || '') && /基準 [A-Za-z0-9._-]+\/[A-Za-z0-9._\/-]+）/.test(r.prompts.plan || '') && !/undefined/.test(r.prompts.plan || '') ? [] : [`沒帶 base 時要用專案的主線分支：${String(r.prompts.plan).slice(0, 300)}`]),
    },
    {
      name: '已跟上',
      fakes: { plan: SYNC_PLAN({ strategy: 'none', behind: 0, conflicts: [] }) },
      expect: (r) => (r.out && r.out.strategy === 'none' && !r.out.halted && !r.labels.some((l) => l.startsWith('apply')) && r.out.plan_agent && r.out.plan_agent.status === 'done' ? [] : [`已跟上不該執行：${JSON.stringify(r.out && { strategy: r.out.strategy, halted: r.out.halted })}`]),
    },
    {
      name: '已推送、沒衝突：merge',
      fakes: { plan: SYNC_PLAN({ strategy: 'merge', behind: 2, published: true, conflicts: [] }), 'apply:merge': ON_BRANCH({ strategy: 'merge', conflicts: [], head_sha: 'a'.repeat(40) }) },
      expect: (r) => (r.out && r.out.strategy === 'merge' && !r.out.halted && /重跑 sdlc-test/.test(r.out.next || '') ? [] : [`merge 後要提示重跑 sdlc-test：${JSON.stringify(r.out && { halted: r.out.halted, next: r.out.next })}`]),
    },
    {
      name: '有衝突：transit',
      fakes: { plan: SYNC_PLAN(TRANSIT), 'apply:transit': SYNC_APPLY({ ...TRANSIT, head_branch: TRANSIT.transit_branch, head_sha: 'b'.repeat(40) }, [{ file: 'src/a.ts', kind: 'seam', resolution: 'x' }]) },
      expect: (r) => (r.out && !r.out.halted && r.out.head_branch === TRANSIT.transit_branch && /awf publish/.test(r.out.next || '') && /--supersedes 1/.test(r.out.next || '') ? [] : [`transit 要換 head_branch 並提示開新 PR：${JSON.stringify(r.out && { halted: r.out.halted, head_branch: r.out.head_branch, next: r.out.next, why: r.out.halt_reason })}`]),
    },
    {
      // 再 sync：上一輪已有中轉分支 merge/demo-into-main-20261012；這一輪 branch 是功能分支，plan 回報加了後綴的新中轉分支，head_branch 不能是上一輪的名字
      name: '再 sync：branch 是功能分支、上一輪中轉分支已存在 → 新的 head_branch 不等於上一輪',
      args: { branch: 'feature/demo' },
      fakes: { plan: SYNC_PLAN({ ...TRANSIT, transit_branch: TRANSIT.transit_branch + '-2' }), 'apply:transit': SYNC_APPLY({ ...TRANSIT, transit_branch: TRANSIT.transit_branch + '-2', head_branch: TRANSIT.transit_branch + '-2', head_sha: 'b'.repeat(40) }, [{ file: 'src/a.ts', kind: 'seam', resolution: 'x' }]) },
      expect: (r) => [
        ...(r.out && !r.out.halted && r.out.head_branch && r.out.head_branch !== TRANSIT.transit_branch && r.out.head_branch === TRANSIT.transit_branch + '-2' ? [] : [`再 sync 的 head_branch 不能是上一輪的名字：${JSON.stringify(r.out && { halted: r.out.halted, head_branch: r.out.head_branch, why: r.out.halt_reason })}`]),
        ...(/--branch feature\/demo\b/.test(r.prompts.plan || '') ? [] : ['plan 派工單要帶功能分支 feature/demo']),
      ],
    },
    {
      name: '中轉分支多解了沒預測的檔',
      fakes: { plan: SYNC_PLAN(TRANSIT), 'apply:transit': SYNC_APPLY({ ...TRANSIT, head_branch: TRANSIT.transit_branch }, [{ file: 'src/a.ts', kind: 'seam', resolution: 'x' }, { file: 'src/other.ts', kind: 'mechanical', resolution: 'x' }]) },
      expect: (r) => (r.out && r.out.halted === true && /不一致/.test(r.out.halt_reason || '') ? [] : ['衝突清單和 plan 不一致時要 halted']),
    },
    {
      name: '固定 rebase 但已推送：工具停下',
      fakes: { plan: (base) => ({ ...SYNC_PLAN({ strategy: 'rebase', behind: 1, published: true, conflicts: [], halted: true, reason: '已推送的分支 rebase 要 force push' })(base), status: 'needs_decision' }) },
      expect: (r) => (r.out && r.out.halted === true && !r.labels.some((l) => l.startsWith('apply')) ? [] : ['plan halted 時不能執行']),
    },
    {
      name: '缺件：執行沒交件',
      fakes: { plan: SYNC_PLAN({ strategy: 'merge', behind: 2, published: true, conflicts: [] }), 'apply:merge': () => null },
      expect: (r) => (r.out && r.out.halted && (r.out.missing || []).includes('apply:merge') ? [] : ['apply 缺件要 halted 並列出 label']),
    },
    {
      // 合併段不讀 branch：走過中轉分支後要指向新 PR 編號，不能叫 sdlc-merge 帶 branch
      name: '中轉分支的下一步：合併段用新 PR 編號',
      args: { pr: 7 },
      fakes: { plan: SYNC_PLAN(TRANSIT), 'apply:transit': SYNC_APPLY({ ...TRANSIT, head_branch: TRANSIT.transit_branch, head_sha: 'b'.repeat(40) }, [{ file: 'src/a.ts', kind: 'seam', resolution: 'x' }]) },
      expect: (r) => {
        const n = (r.out && r.out.next) || ''
        return [
          ...(/sdlc-deliver/.test(n) && /branch=merge\//.test(n) ? [] : [`next 要叫 sdlc-test、sdlc-deliver 帶 branch：${n}`]),
          ...(/--supersedes 7/.test(n) && /新 PR 的編號/.test(n) ? [] : [`next 要說合併段用新 PR 編號：${n}`]),
          ...(/sdlc-merge[^。；]*branch/.test(n) ? [`next 不能叫 sdlc-merge 帶 branch：${n}`] : []),
        ]
      },
    },
    {
      // B-9：plan 判 transit 卻沒有中轉分支名：不能執行
      name: 'transit 缺中轉分支名要停下',
      fakes: { plan: SYNC_PLAN({ ...TRANSIT, transit_branch: undefined }) },
      expect: (r) => (r.out && r.out.halted && /transit_branch/.test(r.out.halt_reason || '') && !r.labels.some((l) => l.startsWith('apply')) ? [] : [`缺 transit_branch 要在 apply 前停下：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason })}`]),
    },
    {
      // B-9：merge／rebase 都在原分支上做，回報的 head_branch 換了分支就要停下
      name: 'merge 回報的 head_branch 不是原分支要停下',
      fakes: { plan: SYNC_PLAN({ strategy: 'merge', behind: 2, published: true, conflicts: [] }), 'apply:merge': SYNC_APPLY({ strategy: 'merge', conflicts: [], head_branch: 'feature/other', head_sha: 'a'.repeat(40) }) },
      expect: (r) => (r.out && r.out.halted && /feature\/other/.test(r.out.halt_reason || '') ? [] : [`head_branch 不是原分支要 halted：${JSON.stringify(r.out && { halted: r.out.halted, why: r.out.halt_reason })}`]),
    },
    // recipe：每個包含 sync 的內建 recipe 一個情境（merge 策略），next 指向 recipe 的下一段
    ...recipeScenarios('sync', () => ({
      fakes: { plan: SYNC_PLAN({ strategy: 'merge', behind: 2, published: true, conflicts: [] }), 'apply:merge': ON_BRANCH({ strategy: 'merge', conflicts: [], head_sha: 'a'.repeat(40) }) },
      expect: (r) => (/awf run-brief/.test(r.prompts['apply:merge'] || '') ? [] : ['apply 派工單要求 verify 用 awf run-brief']),
    })),
  {
    // rebase 前的備份 ref（profile 的 conventions.sync.backup_ref）：有設才在派工單寫出樣式，並請工具讀 profile
    name: '可設定：conventions.sync.backup_ref → rebase 的派工單寫出樣式，apply 帶 --methodology',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), sync: { ...((p.conventions || {}).sync || {}), backup_ref: 'refs/backup/<date>/<branch>' } } }),
    fakes: { plan: SYNC_PLAN({ strategy: 'rebase', behind: 2, published: false, conflicts: [] }), 'apply:rebase': ON_BRANCH({ strategy: 'rebase', conflicts: [], head_sha: 'c'.repeat(40) }) },
    expect: (r) => {
      const p = r.prompts['apply:rebase'] || ''
      return [
        ...(/備份 ref（refs\/backup\/<date>\/<branch>）再 rebase/.test(p) ? [] : ['派工單沒有寫出設定的備份 ref 樣式']),
        ...(/apply [^\n]*--config \.claude\/teams\/guard\.config\.json --methodology \.claude\/teams\/methodology\.json\n/.test(p) ? [] : ['apply 沒有帶 --methodology（工具讀不到設定）']),
      ]
    },
  },
  {
    name: '可設定：backup_ref 不合規則（不在 refs/backup/ 底下）→ 派工單和原本相同，不帶 --methodology',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), sync: { ...((p.conventions || {}).sync || {}), backup_ref: 'refs/heads/<branch>-<date>' } } }),
    fakes: { plan: SYNC_PLAN({ strategy: 'rebase', behind: 2, published: false, conflicts: [] }), 'apply:rebase': ON_BRANCH({ strategy: 'rebase', conflicts: [], head_sha: 'c'.repeat(40) }) },
    expect: (r) => {
      const p = r.prompts['apply:rebase'] || ''
      return [
        ...(/備份 ref（refs\/backup\/…）再 rebase/.test(p) ? [] : ['不合規則的樣式要退回原本的說法']),
        ...(/apply [^\n]*--methodology/.test(p) ? ['不合規則時不該帶 --methodology'] : []),
      ]
    },
  },
  {
    name: '可設定：backup_ref 有設但這次走 merge → apply 不帶 --methodology（備份 ref 只有 rebase 用）',
    profile: (p) => ({ conventions: { ...(p.conventions || {}), sync: { ...((p.conventions || {}).sync || {}), backup_ref: 'refs/backup/<date>/<branch>' } } }),
    fakes: { plan: SYNC_PLAN({ strategy: 'merge', behind: 2, published: true, conflicts: [] }), 'apply:merge': ON_BRANCH({ strategy: 'merge', conflicts: [], head_sha: 'a'.repeat(40) }) },
    expect: (r) => (/apply [^\n]*--methodology/.test(r.prompts['apply:merge'] || '') ? ['merge 不該帶 --methodology'] : []),
  },
  {
    // 分支含合併 commit：plan 的 merge_commits 與 warnings 要抄進 payload.sync（派工單欄位清單含這兩個鍵），工具回傳的 plan 原樣保留，不影響 strategy 判斷
    name: 'plan 回報合併 commit 數與提醒：欄位原樣保留、派工單欄位清單含這兩個鍵',
    fakes: { plan: SYNC_PLAN({ strategy: 'merge', behind: 2, published: false, conflicts: [], merge_commits: 2, warnings: ['分支含 2 個合併 commit，改走 merge'] }), 'apply:merge': ON_BRANCH({ strategy: 'merge', conflicts: [], head_sha: 'a'.repeat(40) }) },
    expect: (r) => {
      const p = r.prompts.plan || ''
      return [
        ...(r.out && !r.out.halted && r.out.strategy === 'merge' ? [] : [`含合併 commit 的 auto 仍應依 plan 走 merge：${JSON.stringify(r.out && { halted: r.out.halted, strategy: r.out.strategy })}`]),
        ...(r.out && r.out.plan && r.out.plan.merge_commits === 2 ? [] : [`plan 的 merge_commits 要原樣保留：${JSON.stringify(r.out && r.out.plan)}`]),
        ...(r.out && r.out.plan && Array.isArray(r.out.plan.warnings) && r.out.plan.warnings[0] === '分支含 2 個合併 commit，改走 merge' ? [] : ['plan 的 warnings 要原樣保留']),
        ...(/merge_commits/.test(p) && /warnings/.test(p) ? [] : [`plan 派工單的欄位清單要含 merge_commits 與 warnings：${p.slice(0, 300)}`]),
      ]
    },
  },
  ...kgScenarios(),
  ...decisionScenarios(),
]
