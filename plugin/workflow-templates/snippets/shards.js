// ── 片段 shards（workflow-templates/snippets/shards.js）：分片驗證的反作弊條目拆解與去重核對 ──
// awf build 內嵌；不要在 workflow 裡手改，改片段後重跑 awf build。只定義函式，需要的值都用參數傳入。
// 這裡不派 agent。去重只用在核對（acShortfall）；呼叫端彙整的 anti_cheat 不去重，各分片的發現各自保留。

// anti_cheat 的條目：字串（舊格式）一律是發現；{kind:'finding'} 是發現（轉成 `where: note` 字串）；
// {kind:'clean'}（不帶 where）是正面結論，不算發現；其他讀不懂的形狀轉成 JSON 字串當發現（只會更嚴）
function acSplit(list) {
  const findings = []
  const clean = []
  ;(Array.isArray(list) ? list : []).forEach((x) => {
    if (typeof x === 'string') findings.push(x)
    else if (x && typeof x === 'object' && !Array.isArray(x) && x.kind === 'clean' && x.where === undefined) clean.push(x)
    else if (x && typeof x === 'object' && !Array.isArray(x) && x.kind === 'finding') findings.push([x.where, x.note].filter((t) => t !== undefined && t !== null && t !== '').join(': ') || JSON.stringify(x))
    else findings.push(JSON.stringify(x))
  })
  return { findings, clean }
}

// 正規化：去頭尾空白、連續空白壓成一個空格；不改大小寫與標點（去重越少越嚴）
function acNorm(s) { return String(s === undefined || s === null ? '' : s).trim().replace(/\s+/g, ' ') }

// 去重用的 key：去掉一個開頭的「[<分片>] 」前綴，再在第一個「: 」切成 where 與 note；
// key＝where 去頭尾空白＋分隔符＋acNorm(note)。沒有「: 」時 where 是空的、整串當 note。
// 一律由「加了分片前綴的字串形式」計算（兩邊同一個函式），結構化與字串形式不會算出不同的 key
function acKey(s) {
  const t = String(s === undefined || s === null ? '' : s).replace(/^\s*\[[^\]]*\] /, '')
  const at = t.indexOf(': ')
  const where = at < 0 ? '' : t.slice(0, at).trim()
  const note = at < 0 ? t : t.slice(at + 2)
  return `${where}\u0000${acNorm(note)}`
}

// want（各分片的發現）有、got（彙整的發現）沒有的 key 清單（不重複、依 want 的順序）；
// got 比 want 多出的不算短少
function acShortfall(want, got) {
  const have = new Set((Array.isArray(got) ? got : []).map(acKey))
  const out = []
  ;(Array.isArray(want) ? want : []).map(acKey).forEach((k) => { if (!have.has(k) && !out.includes(k)) out.push(k) })
  return out
}
