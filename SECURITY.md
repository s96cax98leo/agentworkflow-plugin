# 安全政策

## 回報漏洞

請用 GitHub 的 **private vulnerability reporting** 私下回報：到本 repo 的 **Security** 分頁，按 **Report a vulnerability** 填表。回報內容只有維護者看得到。

- 請不要開公開 issue、PR 或討論串描述尚未修正的漏洞。
- 回報時請附：受影響的版本（`plugin/.claude-plugin/plugin.json` 的 `version`）、作業系統與 hook 註冊方式（plugin 或 project）、重現步驟，以及你判斷的影響範圍。
- 範例資料請用虛構內容（例如「示範客戶 ACME」），不要附上真實的憑證、token 或客戶資料。

收到後會在 GitHub 的安全通報裡回覆、討論修正方式，修好後發佈新版本並在 `CHANGELOG.md` 註明。

## 支援的版本

目前只支援**最新的主版本**：安全修正只發佈在它最新的那一版（版本號見 `CHANGELOG.md` 最上面一節）。舊版請先升級（步驟見 `CHANGELOG.md` 各版本的「升級步驟」）。

| 版本 | 支援 |
|---|---|
| 最新的主版本（它最新的一版） | 是 |
| 更舊的版本 | 否 |

已 init 的專案不會自動更新 scaffold 的檔案；升級 plugin 後要在專案裡跑 `awf init --upgrade`，scaffold 的修正才會生效。

## 威脅模型摘要

### hook 是 client 端的減速帶，不是信任邊界

`plugin/hooks/` 的守門 hook（`awf hook guard-shell|guard-paths|envelope`）在使用者的電腦上執行，用來擋下 agent 的誤操作：推送受保護分支、寫上游、越權寫入、合併與核准 PR 等。它**可以被繞過**：使用者可以停用 plugin、改設定，有權限的程序也可以不經過 Claude Code 直接操作 git 與 GitHub。

所以真正的信任邊界在**伺服器端**（哪些寫法擋不住，見下面〈守門擋不住的寫法〉）：

- base 分支的 ruleset（或 branch protection）：禁止直接 push、要求 PR、要求 review。
- required status check：`plugin/scaffold/.github/workflows/agent-merge-gate.yml.tmpl` 產生的 merge gate CI，從受保護的 base 執行確定性 gate。
- 合併用的身分（GitHub App 或專用帳號）只給需要的權限，搭配 CODEOWNERS。

自動合併的完整信任模型見 `docs/自動合併信任模型.md` 與 `docs/adr-agent-auto-merge.md`。

### 守門擋不住的寫法

`awf hook guard-shell` 看的是「這次要執行的指令文字」。直接寫出來的 `git push`、`gh pr merge`、`gh api`、`awf save-run approve` 這類指令它認得；`bash -c`、`eval`、`pwsh -Command` 包住的內層指令會展開來看，`xargs` 這類看不到子指令的轉呼叫當成寫入處理。但是下面幾種寫法，從字面看不出最後會執行什麼，hook 擋不住，或只能擋到一部分：

- **複製或改名執行檔再執行**：把 `awf`、`gh`、`git` 複製到別的路徑或換個檔名，再用新名字執行。
- **alias、shell function、符號連結**：先替指令取別名，之後只出現別名。
- **從 stdin 把指令餵給 shell 或直譯器**：指令內容不在指令列上（管線、here-doc、讀檔轉給 `sh`）。
- **先寫成腳本檔再執行**：寫檔和執行分成兩步，各自看起來都無害。
- **透過別的程式的設定間接執行**：git 的 alias 與 hook、`make` 的 target、套件管理工具的 scripts、編輯器或測試工具的設定檔等，讓另一個程式代為執行。

1.0 起，下面這些會展開來看：指令替換（`$(…)`、反引號、`<(…)`，含雙引號裡與巢狀的）、ANSI-C 引號與大括號展開改寫的子指令、藏在包裝或 shell 關鍵字後面的 `bash -c`、會執行參數的指令（`trap`、`watch`、`git bisect run`、`git rebase -x`、awk 的 `system()`、`osascript` 的 `do shell script`），以及 `awf run-brief --log` 的寫入目標。即使如此，這幾種仍然擋不住或只擋到一部分：

- **執行時才組出來的名稱或路徑**：執行檔名用字串相接或運算得到（PowerShell 的 `& ('aw'+'f') …`、`-EncodedCommand`、base64 解碼後再執行）；`awf run-brief --log "$變數"` 的實際路徑（變數與指令替換的值 hook 看不到，只檢查寫得出字面路徑的；唯讀角色的 `--log` 路徑裡有變數時，只有同一條指令最外層、只賦值一次、在使用之前的字面值賦值才採用展開後的路徑，其餘一律擋）。
- **指令替換超過上限**：一條指令裡超過 256 個指令替換或巢狀超過 4 層時，team agent 直接擋下；主 session 只檢查看得到的部分。
- **主 session 的字面比對規則不進 `bash -c` 的內層**：推受保護分支、讀機敏檔這幾條對主 session 的規則，只看直接寫出來的指令與指令替換的內層；`awf` 子指令與唯讀角色寫檔的檢查才會展開 `bash -c`。
- **別的語言的程式文字只做字面比對**：awk、`osascript` 裡要看得到 `awf <子指令>` 才擋；把名稱拆開或用變數組合就看不到。沒有列出的「會執行參數」的程式（編輯器的 `-c '!…'`、`git -c core.pager=…`、`GIT_EXTERNAL_DIFF=…` 這類環境變數）也看不到。
- **here-doc 的內文不當成指令**：內文餵給誰由前面的指令決定（同上面「從 stdin 餵給 shell」）；只有沒加引號的 here-doc 內文裡的指令替換會檢查。加了引號的 here-doc（`<<'EOF'`）內文裡的反引號也不算進「指令替換太多」的上限（`<<` 要在引號外、不在註解裡，而且找得到結尾界線，才當成 here-doc）。

1.0 第二次審查後另外補上的（都只對 team agent），和它們各自仍然看不到的部分：

- **變數間接**：同一條指令裡的簡單賦值（`d=_tpm/runs; echo x >> $d/links.jsonl`、`export 名=值`、PowerShell 的 `$名 = '值'`）會展開一次再比對。看不到的：值本身來自另一個變數、指令替換或運算的；超過 16 個變數、值超過 256 字、指令超過 16KB 的；前一條指令設好、這一條才用的環境變數；`read`、`printf -v`、陣列、`${名:-預設}` 這類寫法。
- **整個目錄搬進受保護的位置**：`cp -r`、`mv`、`rsync`、`ln`、`Copy-Item -Recurse`、`Move-Item` 的目的地是 `.github` 或 `.claude`，或來源本身就叫這個名字時擋。看不到的：**`git apply`、`git am`、`patch`、`tar`／`unzip` 解到上層目錄**——內容在 patch 或壓縮檔裡，指令文字看不出會寫到 `.github/workflows/`；`git checkout <別的分支> -- .github`、`git stash pop`、`git merge` 帶進來的檔同樣看不到。這些改動仍然要過 PR 與伺服器端的 CODEOWNERS。
- **知識圖的檔**：作用目錄已經在 vault 裡的寫入、`sqlite3 <graph.db>` 會擋。看不到的：用別的程式開 SQLite 檔（直譯器裡的 sqlite 模組沒有寫出 `graph.db` 的檔名時）。
- **「唯讀」子指令裡會寫檔或執行東西的旗標**：`awf script assemble`／`--out`、`awf checklist check … --write`、`awf deliverables status … --write`、把 git 的選項塞進參數（`awf check-rules --git . --output=<檔>`、`--upload-pack=<指令>`）、設定或拿掉 `CLAUDE_PROJECT_DIR`（`awf watch --once` 會執行那個專案 profile 的通知指令）會擋。看不到的：`awf checklist check <檔>` 不帶 `--write` 照舊放行，而它會把檔裡每一項的驗證指令交給 shell 執行（內容不在指令列上，和「先寫成腳本檔再執行」相同）；`awf hook guard-shell`／`guard-paths` 是公開的入口，自己餵一份輸入就能讓它轉呼叫另一個 repo 的 `.claude/hooks/guard-*`（等於執行那個 repo 裡的腳本，和「先寫成腳本檔再執行」相同）；在沒有 `CLAUDE_PROJECT_DIR` 的環境裡先 `cd` 到別的目錄再跑 `awf`，工具認到的專案根就是那個目錄。
- **`~/.claude/projects/`**（Claude Code 的記憶與對話紀錄）：模版角色的 Write／Edit 與 shell 寫入會擋，讀不擋。看不到的同上面幾類（變數組出來的路徑、直譯器裡算出來的路徑）。
- **進對話的文字**：SessionStart 的摘要與提問時帶的位置清單，每一欄都清過（一行、去掉控制字元、反引號、角括號、截短），寫得像指示的整筆不放。這是關鍵字與句式的比對，不是理解：換一種說法、換一種語言就可能通過。所以這兩個 hook 的輸出一律包在資料標籤裡，主 session 應該把它當資料；決策只列筆數與位置，不列文字。

這些不是待修的個別漏洞，而是「在使用者電腦上檢查指令文字」這種做法的極限：同一台機器上有 shell 權限的程序，總找得到 hook 沒看過的寫法。所以：

- hook 只當輔助，用來擋下 agent 的誤操作與明顯的越權，不拿來當唯一的防線。
- 合併、核准、推受保護分支能不能成功，由伺服器端決定（下一段的 ruleset、required check、CODEOWNERS、合併身分的權限）。本機的紀錄（`run.json`、`merge-audit.jsonl`）也不是信任來源：merge gate 的 CI 從受保護的 base 分支重新判定，不採信 PR 或本機帶來的結論。
- 本機的閘門不拿「目前目錄」當專案：專案根是 `--project-dir`、`CLAUDE_PROJECT_DIR`，或從目前目錄往上找到的最外層 `.claude/teams/VERSION`，找不到就報錯。在 PR 的 checkout 裡執行，裡面自帶的 `.claude/teams/`（設定、schema、profile）不會被採用。
- 發現 hook 該擋而沒擋的**直接寫法**，仍然歡迎照上面的方式回報。

### 用 Codex 執行時的守門

`awf codex run` 用 Codex CLI 跑 SDLC 的段，守門由 `awf hook codex` 負責；任何不確定都擋。它和 Claude Code 端一樣是 client 端的減速帶，**不是信任邊界**；Codex 的主對話不受它保護。

- **為什麼帶 `--dangerously-bypass-hook-trust`**：沒被信任的 hook 會被 Codex 默默略過。帶這個旗標的同時，每次開跑前實際叫 Codex 嘗試被禁止的動作，確認不了就拒絕開跑；每次呼叫另帶 `--ignore-user-config`。
- **這個旗標的風險**：專案 `.codex` 的 hook 也會不經信任就執行，所以偵測到專案 `.codex` 帶 hook 或有允許清單以外的設定時拒絕開跑。使用者層 `hooks.json` 帶 hook 時預設拒絕；`--allow-user-hooks` 放行的 hook 不受守門。
- 不使用 `--dangerously-bypass-approvals-and-sandbox` 與 `danger-full-access`。沙箱限制寫入、不開網路，但不擋讀檔。
- **`.git` 開放寫入**：寫程式的 agent 要能 commit。守門擋下對 `.git` 的 `config`、`hooks`、`info` 的讀寫；執行器另在派工前後比對，有變就停下、不採用結果。比對是事後的，改動要由人清掉。最後一次比對之前，會先終止 agent 留下的背景行程；`awf` 自己被強制結束時來不及做。
- **run 目錄裡的 symlink**：agent 在沙箱裡放得了指向專案外的 symlink。執行器寫檔時不跟隨它；run 目錄或規格目錄有 symlink 時拒絕開跑，或停下、不採用結果。
- **`awf` 自己的檔**：專案的 `.claude/`（守門設定、profile 的檢查指令）、這個 run 的 `run.json`、段結果與 `.wf/` 腳本、其他 run、知識庫目錄，之後會在沙箱外執行或採信。沙箱把它們設成唯讀，每次開跑前實際試寫一次，擋不住就拒絕開跑；執行器另在派工前後比對設定、這個 run 的狀態與腳本，有變就停下、不採用結果。停下時先還原列出的檔，再跑任何 `awf` 指令。
- **分支裡的程式會在沙箱外執行**：profile 的 `constraints[].check` 由 `awf done` 在 epic worktree 跑，跑到的是 agent 寫的程式（和用 Claude Code 執行時一樣）。不能接受的話，不要設 `check`，或只在 CI 跑。
- 萬用字元拼出的機敏檔名、遞迴搜尋、執行既有腳本間接做事擋不住。
- 用 Codex 跑的段一律由人核准。

細節見 [`docs/用Codex執行.md`](docs/用Codex執行.md)。

### 閘門紀錄的「誰核准」靠主 session 照實填

`awf approve --by <誰>` 的值由呼叫的人（通常是主 session）給，工具分不出是人在打字還是模型代決。主 session 也能直接改 run.json（team agent 不能，hook 會擋）。所以：

- 開了自動駕駛（`decisions.autopilot`）時，代決要記成 `--by autopilot`；用人名代替，稽核就看不出哪些是代決。`awf doctor` 在「開了自動駕駛卻全是人名核准」時警告，但擋不住。
- 不靠「誰核准」的部分照樣由工具重算：政策與自動駕駛的判定、結案時的合併證據（1.2.3 起 `awf save-run close` 要 merge-audit.jsonl 有對應的紀錄，只把 run.json 的 merge 段改成 done 不能結案）、`awf publish` 重跑整條閘門鏈，而且不接受代決的核准。
- 真正要人簽核的動作（推送、合併到受保護分支）仍以伺服器端的 ruleset 為準。
- 自動駕駛代決 plan（1.2.4）的〈需求對照〉核對只證明「intent 寫的每一條都對得回需求原文、原文每一條都有對到」，查不到需求原文本身沒寫的事。需求寫得不完整時，代決的 plan 一樣會「正確地」做出不是實際需要的東西；所以預設不代決 plan，要明寫授權，並用結案摘要的〈代決〉與 `awf save-run autopilot-log` 抽查。

#### 人核准的真實性（`human_decision_rules`）

設定檔的 `human_decision_rules` 設為 `true` 時，hook 對非 team agent（主 session、非模版 subagent、使用者自己的 agent）擋下決定類指令 D1–D22：帶 `--by` 的類別只放行 `--by policy` 與 `--by autopilot`，人名一律擋；不帶 `--by` 的類別（`next --revise`、`publish`／`next --confirm-skipped-subtasks`、`deliverables sync --reviewed`、`next --skip spec-apply`）出現即擋。D17 是 `save-run complete-halted`、D18 是 `save-run pr-merged`（兩者工具端本來就拒絕 policy／autopilot，所以開啟後只能由人在自己的終端機跑）。D19～D22 是收尾與衍生工作帳本的人工決定：`save-run closeout-done`（D19）、帶 `--by` 的 `save-run closeout-run`（D20；不帶 `--by` 是跑產生器或檢查，不算決定）、`save-run ledger-set`（D21）、`save-run ledger-dup`（D22），工具端同樣拒絕 policy／autopilot；唯讀的 `closeout-status`、`ledger-list` 照舊放行。預設關閉、沒開時行為與輸出逐字不變；`awf init --upgrade` 不補這個鍵，要自己加。

- **身分只在 hook 層分辨，工具不判身分。** `awf` 看到的只有 `--by` 的值；開啟時工具另外只做兩件事：決定紀錄多寫 `via`（`policy`、`autopilot`、`human-or-bypass`）、收到多個 `--by` 拒絕執行。
- **`via` 的 `human-or-bypass` 分不出人自己的終端機與繞過 hook。** 兩者都是 `--by <人名>`，紀錄長得一樣，所以這個值不是「人確實簽核」的證明。
- **繞過與痕跡清單（hook 只是輔助，信任邊界仍在伺服器端）：**
  1. 寫成腳本檔再執行：hook 只看到執行腳本的指令，看不到檔案內容裡的 `awf approve`。把 `awf` 複製或連結成別的檔名再執行（例：`ln -s "$(command -v awf)" ./zz` 之後 `./zz next …`）同理（SEC-9）。
  2. 手改 run 狀態檔（run.json）：主 session 能直接改，team agent 不能。
  3. 改設定關掉開關：主 session 能把 `human_decision_rules` 改回 `false`。
  4. 改填 `--by autopilot`：hook 放行，要靠 `awf doctor` 的提示與結案摘要〈代決〉抽查；`awf` 對 autopilot 另有自己的判定。
  5. skill 注入的 shell 指令不經 PreToolUse：不會被 hook 看到。
  6. 自己的終端機與繞過分不出（`human-or-bypass`）：見上。
  7. 看不清子指令的 awf 呼叫（已處理項）：只在「看得出可能是 awf」時 fail closed，判定是 (a) 指令位置的詞是 `awf`、`awf.cmd`、`awf.exe` 卻沒解出呼叫；(b) 子指令空，或含 `$`、反引號、大括號；(c) 執行檔是變數且第一個參數整詞等於 `save-run`、`next`、`approve`、`deliverables` 或 D1–D22 的子指令關鍵字；(d) 呼叫可能做決定（`next`、`publish`、`approve` 一律算；`save-run` 只算 `approve`、`decide`、`escalate`、`close`、`abandon`、`confirm-unconfirmed`、`reject-unconfirmed`、`followup`、`complete-halted`、`pr-merged`、`closeout-done`、`closeout-run`、`ledger-set`、`ledger-dup`；`deliverables` 只算 `configure`、`sync`；操作本身看不清也算），而任何參數含 `$`、反引號或大括號（決定類旗標可能是拼出來的，例如 `--confirm-merg$(echo e)`、`--{revise,run}`、`$'--revis\x65'`、`--revis${E}e`、PowerShell 反引號（`` --revi`se ``））。(d) 不靠前篩：有可能做決定的 awf 呼叫，或看不清的 awf 呼叫，一律進判定（SEC-2），所以開啟時 `awf next --run $R` 也會被擋，參數要寫字面值；唯讀的 `awf save-run status $R`、`awf watch --run $R` 照舊放行。`awf state <子指令> …`（狀態機照原路執行）判定前先拿掉 `state` 前綴，和直接寫法一樣判（SEC-3）。`git rebase --skip`、`gh issue close 3`、`./configure`、`$EDITOR close.md`、`cargo test approve_flow` 照舊放行。
  8. opaque 剩餘範圍，誤擋：執行檔是變數、第一個參數剛好是上述整詞關鍵字的非 awf 指令（例：`$X approve`）仍會被擋，人改在自己的終端機跑。
  9. opaque 剩餘範圍，漏擋（已知繞過）：執行檔與第一個參數都是變數（`$A $sub approve …`）不構成 (c)，hook 擋不到。
  10. glob 展開拼出旗標（已知繞過）：先建一個檔名就是旗標的檔（例：`--revise`），再寫 `awf next --run r --revis?`，Bash／zsh 會展開成 `--revise`，hook 看不到也不寫痕跡。`?`、`[`、`*` 常出現在 `--note`、`--answer` 的文字裡，算進看不清會誤擋正常指令，所以不擋；前置要先寫檔，成本和第 1 點相同。PowerShell 不展開，不受影響。
  11. PowerShell 算出來的指令名（已處理項，SEC-6、SEC-7）：`& (…)`、`&(…)`、`. (…)`、`iex`／`Invoke-Expression` 接運算式、變數或字串、`$ExecutionContext.InvokeCommand`，包在字串裡（`pwsh -Command "…"`、`iex "…"`）或從 Bash 工具呼叫 `pwsh -c "…"` 也算；只要原始指令裡有決定類關鍵字就當看不清擋下並寫痕跡（字串裡剛好有 `& (` 又有決定類關鍵字的非 awf 指令會誤擋，人改在自己的終端機跑）。`Start-Process`（別名 `saps`、`start`）的 `-ArgumentList` 在正規化時會丟掉 `-` 開頭的元素，所以指令位置（段首、`;`、`|`、`&`、括號、大括號、`=`、`return`／`throw`／`exit` 之後，`-c`／`-Command`（含縮寫，例 `-co`）、`/c`、`/k` 後面，或 `pwsh`／`powershell` 的第一個非旗標參數）直接寫出 `Start-Process`／`saps`／`start` 又有決定類關鍵字時擋（SEC-8）；參數或引號裡的 start（`npm start`、`git commit -m "start …"`）不算；沒有決定類關鍵字時放行。直接寫名稱以外的形狀認不出來、照樣漏擋（SEC-10，已知繞過，不用先寫檔，成本比第 1 點低）：模組限定名稱（`Microsoft.PowerShell.Management\Start-Process …`）、`& 'Start-Process' …`、名稱中間夾反引號（``Start-Pro`cess``）；根本修正（正規化不丟旗標）在另一個需求。剩下的漏擋（已知繞過）：其他取得指令的方式（例：`Get-Alias`、`New-Alias` 先定義別名再呼叫、`[scriptblock]::Create(…)`），以及把決定類關鍵字也拼出來的寫法（關鍵字不在原始指令裡，前篩看不到）；成本和第 1 點相同。
- **`hook-trace.jsonl`**：開啟時每次判定一筆決定類指令，附加一行到 `<runs_dir>/hook-trace.jsonl`，欄位 `ts`、`run`、`verdict`、`kind`、`rule`、`tool`、`agent`；不放指令全文與 `--by` 的值。只供稽核，不參與 `via` 與任何閘門判定。已知限制：team agent 寫不到，但主 session 可以改寫；檔案達 256 KB 就停寫（`awf doctor` 的 `human-decision-trace` 提示，確認不需要稽核後刪除或改名）；Windows 上並行附加不保證原子，POSIX 單行小於 4 KB 不交錯也只是假設；寫入失敗不影響判定。

### hook 跑不起來時放行

以 user scope 安裝的 plugin，hook 會套用在使用者的**所有專案**，包括沒有 init 過的專案。如果「找不到執行檔就擋下所有工具」，使用者會被整個鎖死，所以 plugin 註冊的 hook 採取以下取捨：

- **hook 本身跑不起來**（找不到執行檔、timeout 等）：放行（`"onFailure": "continue"`，timeout 10 秒）。
- **hook 跑得起來**：輸入壞掉一律擋（exit 2）；守門設定載入失敗或程式內部出錯時改用內建的最小規則（擋 push、合併、核准、GitHub API 寫入），不會因此全部放行。
- **程式內部出錯時依身分分開**：規則已經開始跑才出錯，而且這次是 team agent（模版角色、登記的擴充 agent），一律擋下：規則沒跑完等於沒檢查，最小規則又不管寫入範圍與 `awf` 子指令。主 session 與使用者自己的 agent 照最小規則，所以使用者不會被鎖死。
- **`guard.config.json` 讀不懂時**：模版角色的寫入全部擋下（讀與唯讀指令照常），主 session 照預設值的規則，可以直接修設定檔。

### 受保護目錄與模版 worktree 的例外

- 回歸基準（`parity_dirs`）與驗收測試目錄（`acceptance_test_dirs`）：dev-implementer 不能寫，Edit／Write 與 shell 寫入都擋；build 段存檔時也核對子任務提交，改到這兩個目錄判 invalid。這是流程的閘門，不是信任邊界；能繞過 hook 的寫法見上面〈守門擋不住的寫法〉。
- `awf build` 的放行只限模版 repo 的連結 worktree 內、目標是 `plugin/workflow-templates/`。使用者專案的 `awf build` 照擋，team agent 不能藉此寫 `.claude/workflows/` 或 `.wf/`。

### 要更嚴格：project 模式

需要「hook 跑不起來就擋」的專案（例如啟用 `auto_merge`），用 project 模式：

```bash
awf init --target <專案> --hooks project
```

hook 改在專案的 settings 註冊，寫入執行檔的絕對路徑，並可設 `"onFailure": "block"`。即使如此，信任邊界仍然在伺服器端。

### plugin 在所有專案執行，所以 hook 的範圍要小

- **單一執行檔**：hook 與工具都是 plugin 內附的 `awf`（Rust），執行時不需要安裝任何直譯器或套件，plugin 裡也沒有會被執行的腳本（啟動器 `bin/awf`、`bin/awf.cmd` 只負責挑對應平台的執行檔）。
- **相依來源固定**：編譯時用到的 crate 鎖在 `Cargo.lock`，只能來自 crates.io（不收 git 來源與 workspace 以外的 path 相依），名單要和允許清單完全一致，新增或間接帶進一個 crate 都要有人明確加進清單。
- **發佈檔可核對**：發佈的執行檔附 sha256 與原始碼雜湊（`plugin/bin/checksums.json`，發佈時產生），可以用 `shasum -a 256 plugin/bin/awf-darwin-arm64` 對照。merge gate 的 CI 執行 gate 之前也會先核對執行檔的 sha256。
- **不連網**：hook 不做任何網路呼叫；`awf` 只有在你執行會碰 GitHub 的子指令（例如 `awf publish`）時才透過 `git`／`gh` 連線。乾跑 workflow 用的 Node 腳本只 import 內建模組與相對路徑，而且不用網路模組。
- **不讀機敏檔**：hook 只讀 hook 輸入與專案的 `.claude/teams/guard.config.json`、執行紀錄，不讀 `.env`、憑證或私鑰。
- **CI 的 action 釘版本**：這個 repo 的 CI 與給專案用的 merge gate CI 範本，action 一律釘 40 字元 commit SHA。

相依來源、允許清單、Node 腳本的 import、action 釘 SHA，以及版控裡沒有 `.env`、私鑰與直譯器快取檔，在發佈前強制檢查。

## 安裝建議

- **釘版本**：要控制更新時機的話，clone 本 repo、checkout 要用的版本 tag，從本機路徑加入 marketplace（見 `README.md` 的安裝段）。
- **review 後再更新**：第三方 marketplace 的自動更新預設是關閉的，建議維持關閉。更新前先讀 `CHANGELOG.md` 與版本之間的 diff，特別是 `plugin/hooks/` 的改動，確認後再執行 `claude plugin update agent-workflow@agentworkflow`（或用 `/plugin` 介面），然後 `/reload-plugins`。
- **伺服器端設定**：照上面「威脅模型摘要」設好 ruleset 與 required check，不要只靠 hook。
