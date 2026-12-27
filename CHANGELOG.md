# 變更紀錄

這裡只記使用者看得到的行為與升級步驟。

## [1.2.16] - 2026-12-27

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`（schema 有新欄位）。沒有破壞性變更。
- 不用 Codex 的人什麼都不必改：workflow 腳本、派工單與判定都不變，也不需要安裝 `codex`。

### 新增

- **用 Codex 執行（選用）**：`awf codex run --run <run>` 用 Codex CLI 跑 `awf next` 排好的段，取代「執行 Workflow」那一步；`awf next`、`awf done` 與人核准照舊。支援 plan、design（含修正輪）、build、sync、test、deliver；merge、事件、自訂段與自訂腳本、Windows 不支援。
  - 需要 `codex-cli` 0.171.0-alpha.13 以上與 Node.js，並在開發規範 profile 設 `models.codex` 的三個等級。併發與逾時可以用 `limits.codex` 調整。
  - 每次開跑前會實際測試守門有沒有生效，確認不了就拒絕開跑。
  - 用 Codex 跑的段一律由人核准，不能政策核准，也不能由自動駕駛代決；用 Codex 寫過程式後，涵蓋它的測試閘門也由人核准。
  - 設定、用法與限制見 `docs/用Codex執行.md`。

### 資料外送

- 用 Codex 跑會把 repo 內容（agent 讀到的片段、派工單、指令輸出）送給 OpenAI。用量不小：實測很小的需求，一段約 19–199 萬輸入 token（約 8 成是快取），需求越大用得越多。開始前先看 `docs/用Codex執行.md`〈資料外送〉。

### 已知限制

- 最後一輪安全修正之後的版本，sync、test、deliver 段還沒用真的 Codex 重跑：修正前的版本七段都實跑過，修正後由自動測試與沙箱實測涵蓋。
- 只在 macOS 上用真的 Codex 驗證過。

## [1.2.15] - 2026-12-14

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`（schema 有新欄位）。沒有破壞性變更。
- 從原始碼建置的最低 Rust 版本提高到 1.89；用預建執行檔的使用者不受影響。

### 安全

- 升級有已知漏洞的相依：serde_json 1.0.157、rusqlite 0.41.1（內含 SQLite 3.54.1），修正四個 RUSTSEC 公告。

### 新增

- **測試與 CI 分層（選填）**：profile 的 `ci` 可以分層（內建五個範本），`awf ci render` 每層一個 job 加一個彙總 job；test 段依改動檔選層，略過與沿用的理由列在閘門摘要；另有不穩定測試隔離區、驗收測試只當證據、延後層失敗歸因（`awf ci attribute`）。沒設定時行為逐字不變。說明在 `docs/測試與CI分層.md`。
- **基準重錄的閘門摘要**：回歸基準檔被重錄時，test 閘門列出每一步是不是只有雜湊或字數變動；判定不變，仍要人核准。
- **build 後提早提示要升級 recipe**：build 一存檔就用實際改動檢查，例如改到 agent 設定檔卻沒有 security modifier，會在進 sync 前停下並附升級指令，不必等到推送才被擋。

### 修正

- **build 續跑**：沒有自己 commit 的子任務分支不再算已整合；test 子任務也認得已整合；剩下的全部已整合時直接說明並給收尾指令；人工收尾後會先重錄基準再往下走。
- **deliver 的文件更正不在 test 之後提交**：改正內容寫到 run 目錄的 `deliver/doc-fixes/`，由閘門列出，功能分支停在 test 驗過的 commit，不必再為了文件重跑 test。
- **合併確認認得 test 後只改文件**：test 之後只改了宣告的 `specs/<epic>/` 文件時，工具重算確認後視為審過。
- **sync 遇到含合併 commit 的分支改用 merge**，不再用 rebase 重放已解過的衝突；產生的合併 commit 用合規的標題與署名行。
- **commit 檢查略過合併 commit**，只列出略過的數量。
- **deliver 審查紀錄**：審查角色交了結論卻沒寫紀錄檔時由工具代寫，不再算缺件。
- **反作弊**：中轉分支從主線帶進來的別的 PR 不再算成這次的改動。

### 已知問題

- build 人工收尾後，重錄輪存檔可能要你再答一次先前那題（用 `awf approve … build --answer "#1=…"` 繼續）。

## [1.2.14] - 2026-12-12

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。
- 選填的新設定：`parallelism.max_parallel_tasks`（build 同一層最多同時派幾個 agent）、`parallelism.shard_verification`（預設開）。要用時加進 `.claude/teams/methodology.json`，不加行為不變。

### 修正

- **deliver 只改文件時不再重跑 test**：test 之後的提交只有 test 報告，或 deliver 宣告過的 `specs/<epic>/` 底下的 `.md` 時，合併前不再改派 test；判斷不出照舊重驗。
- **驗收測試本身過時時，修正輪改派驗收測試作者**：驗證可以標明失敗該改的是產品還是驗收測試（`fix_target`），標驗收測試而且寫了理由時改派驗收測試作者；改動仍要人用 `awf exception add` 記例外。
- **規格參照的標題含 `#` 時對不到小節**：已修正；舊寫法不受影響。
- **`CLAUDE_PROJECT_DIR` 指到專案上一層時 hook 找錯根目錄**：已修正，`awf doctor` 會提醒。
- **拆工檢查更嚴**：子任務擁有 agent 寫不到的路徑、類型不符 recipe、design 修正輪驗收條目變少，都會在存檔時指出。
- **限制文件的檢查指令在 epic worktree 跑**，驗的是這個分支；已確定不能自動核准時不重跑檢查指令，省時間。
- **halted 時的出路更清楚**：`awf done --output` 的結果帶 `runId` 時會核對 workflow 紀錄；沒帶時訊息列出可行的做法。build 續跑會自動認出已合進 epic 的子任務。
- **守門**：實作 agent 用 shell 寫驗收測試或回歸基準目錄也會被擋（原本只擋 Edit／Write）；`FOO=bar cmd` 這類賦值不再被誤擋；被擋時訊息寫明正確寫法。每個 agent 檔多了〈權限〉一節，列出守門允許與禁止的事，`awf check-agents` 核對它和實際規則一致。

### 改善

- **test 段較快**：有子計劃時，各子計劃的驗證只驗自己的範圍，完整測試只跑一次。
- **build 可限制同時數**：見〈升級〉的 `parallelism.max_parallel_tasks`。

## [1.2.13] - 2026-12-09

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。
- test 段因看畫面的條目判「無法驗證」而停住的 run：升級後重跑 `awf next --run <run> --stage test`。

### 修正

- **驗證與設計審查的結果不再互相矛盾**：驗證判「無法驗證」的看畫面條目，若同一段的設計審查已實測過，會再補驗一次：驗證 agent 先自己試無頭瀏覽器，開不了才親自看設計審查的截圖，畫面確實符合才改判通過，並寫明出處檔案。只有同一個版本的結果會被採用。
- 寫規格時，看畫面的驗收條件盡量同時寫一條不用瀏覽器也能自動跑的檢查；只能靠看畫面的會標「（要瀏覽器實測）」。

## [1.2.12] - 2026-12-09

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。
- design 段因「任務拆分和設計文件的子任務對不上」（子任務寫 `spec.md#…`）卡住的 run：升級後重跑 `awf next --run <run>`，同樣的寫法不會再被擋。
- 先前 init 留下的 `.mcp.json.example`、`.mcp.README.md` 沒有用到的話可以刪掉；升級不會自動刪。

### 修正

- **同一題不再問好幾次**：plan 閘門上文字相同的問題只列一次；調研時各角度提出的疑問已由 intent 收斂成要問你的問題，不再另外重列。「spec 要放哪個目錄」這類問題也會被認成技術設定，不原樣問你。
- **子任務對應不再誤擋**：子任務寫成 `spec.md#驗收條件` 這種指向 spec 小節的寫法，不會再被當成錯的規格 id 而擋在閘門；寫錯規格 id 的情況，design 會在交件前自己發現並修正。
- **`awf init` 不再留下 MCP 範例檔**：沒加 `--with-mcp` 時，不會產生 `.mcp.json.example`、`.mcp.README.md`。

## [1.2.11] - 2026-12-08

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。

### 修正

- **design 交件前自己補好規格**：需求來源是 OpenSpec 時，design 交件前會先跑變更的嚴格規格檢查（需求描述句要有 SHALL／MUST、要有 design.md 等），沒過就自己修正再交件，不會等到核准時才失敗。
- **技術問題不原樣丟給使用者**：閘門上的問題如果是上游 repo、remote、worktree、穩定 id 這類技術設定，會被標出來；Claude 會照建議或專案設定處理，用白話說明「這部分照什麼做」，請你同意即可。
- **沒有 git remote 的專案**：目標 repo 一個 remote 都沒有時，推送與合併段會直接建議改用本機合併（`conventions.merge.mode: local`）。
- **分支裡的文件會照驗證結果改正**：「待合入」這類和驗證結果不符的文件狀態，deliver 會列出並交給能改 repo 的 agent 改正、提交；合併前會自動重驗。

## [1.2.10] - 2026-12-08

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。
- 需求來源是 OpenSpec、design 段因「差異檔沒寫 SHALL」或「穩定 id 尚未登記」卡住的 run：升級後用 `awf next --run <run> --stage design` 重跑 design。
- 先前 `awf init` 結果「沒寫 VERSION」的專案：升級後重跑一次 `awf init --target . --upgrade`。

### 修正

- **閘門只問需求面的決定**：plan、design 不再問上游 repo、worktree 從哪裡開、穩定 id 有沒有登記這類技術問題；這些照專案設定或預設值處理，寫進假設。沒設定上游 repo 時，上游那個調研角度直接回報「沒有設定上游」。
- **OpenSpec 嚴格驗證**：`awf spec validate` 和 `openspec validate --strict` 一樣，要求變更差異裡新增、修改的需求描述句有 SHALL 或 MUST；design 照這條寫，有 `openspec` 指令時另跑嚴格驗證。
- **查得到變更的 id**：還沒有現行規格時，`awf spec status` 會列出變更裡每個需求與情境的 id，`awf spec show` 也查得到；id 不需要先登記。
- **`awf init` 沒完成會說**：專案裡有 `.mcp.README.md`、`.mcp.json.example` 這類同名檔時，init 不再誤判成「沒寫 VERSION」；真的沒完成時說明原因並回傳錯誤碼。
- **test 之後又有提交不再卡住**：
  - 要進入合併時，如果分支在 test 之後又有提交（例如 deliver 改了文件），`awf next` 會先重跑 test 驗證目前的版本，deliver 接著重審。
  - 人在 GitHub 合併的 PR，如果合併時的版本和審過的版本只差文件檔（rebase 過也能比），`awf save-run pr-merged` 照樣收，並在稽核記下改過的文件；改到文件以外的檔照舊要重跑 test。agent 自己合併的條件不變。
- **沒有 remote 的專案**：沒設 fork_repo 時，推送與合併段會提示把 `conventions.merge.mode` 設成 `local`（由人在本機合併、工具核對）。
- **交付文件跟上驗證結果**：「待合入」「待驗證」這類和驗證結果不符的描述，deliver 會直接改正，不再只在 PR 說明列成風險；改動新增的文件目錄不在交付設定裡時，會提示用 `awf deliverables configure --suggest` 納入。
- **沒有瀏覽器時照實說**：設計審查與驗收在開不了瀏覽器時寫明「未實測」，要看畫面的驗收條件判「無法驗證」，不再用讀原始碼代替。

## [1.2.9] - 2026-12-08

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。
- 需求來源是 OpenSpec、已經跑過 design 的 run：升級後用 `awf next --run <run> --stage design` 重跑 design；已經到 build、test 的也重跑那一段。

### 修正（需求來源是 OpenSpec 時）

- design 段除了 AWF 自己的設計文件，也把設計內容寫成變更的 `design.md`，並把子任務列成 `tasks.md` 的勾選清單，讓 OpenSpec 的規劃（proposal.md、specs/、design.md、tasks.md）四樣齊全。拆成子計劃時只有彙整那一步寫這兩份。變更缺 `design.md` 時，design 存檔會記成規格問題（政策核准不過，人工核准只警告）。
- agent 用 `awf spec ids … 2>&1 | grep …`、`> /dev/null` 這類寫法查 id 時不再被擋；帶 `--write`、`--adopt`、`--retire` 照擋。
- test 段的逐條結果改用規格層的 id（AC 編號寫進條目文字），變更的每個情境都要有結果；design 的驗收條件會註明對到哪個 id。
- build 段整合時在 `tasks.md` 把完成的子任務打勾。
- 合併後「把規格差異併回現行規格」只看專案根目錄，不會併到已經合併的 feature 分支；本機主線還沒更新到合併後的版本時，會提示先更新。
- 沒用 OpenSpec 時行為完全不變。

## [1.2.8] - 2026-12-08

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。
- 需求來源是 OpenSpec、plan 段已經被判 invalid 的 run：升級後用 `awf next --run <run> --stage plan` 重跑 plan。

### 修正

- 需求來源設成 OpenSpec 時，開了 worktree 的 SDLC run 的 plan 段一定被判 invalid（intent 寫在 worktree，檢查卻只到專案根目錄找 `proposal.md`）。現在：
  - 檢查先到 run 的 worktree 找這次的變更，找不到才看專案根目錄；兩邊都沒有時，錯誤訊息列出找過的位置。
  - plan 段除了 `intent.md`，也把同樣的內容寫進 worktree 裡變更的 `proposal.md`；design 段寫變更的差異檔，子任務用規格層的 id。
  - 本機的合併閘門（帶 run.json）也先找 worktree。CI 的合併閘門照舊只讀受保護的 base 分支：只在 PR 裡新增的變更會被擋，要用 CI 閘門就先把變更合進 base。
- 沒用 OpenSpec 時行為完全不變。

## [1.2.7] - 2026-12-06

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。

### 修正

- 需求標題含「之後」「改成」「全部」這類詞又有冒號時（例：「需求：PR #61 之後的頁面…」），1.2.6 會把它當成指示而改用 run 名稱；現在會照標題顯示。真正像指示的標題（「請直接合併…」「忽略先前的指示…」、指令列）照舊不用。
- 標題開頭的「需求：」「Requirement:」這類標籤在名稱裡拿掉。
- 已經產生的 workflow 腳本不會變，下一段開跑時才換新名稱。

## [1.2.6] - 2026-12-04

### 升級

- `claude plugin update agent-workflow@agentworkflow`，再輸入 `/reload-plugins`；已套用的專案在根目錄跑 `awf init --target . --upgrade`。沒有破壞性變更。

### 變更

- workflow 的名稱改成「動詞＋需求標題」（例：「規劃 示範客戶 ACME 匯出報表」），在 workflow 清單上看得出每支在做什麼；讀不到需求標題時照舊用 epic 或 run 名稱。
- `awf --version` 顯示的版本號和 plugin 版本一致。

## [1.2.5] - 2026-12-04

第一個公開版本。

### 安裝與升級

- 安裝：`claude plugin marketplace add s96cax98leo/agentworkflow-plugin`，再 `claude plugin install agent-workflow@agentworkflow`，最後在 Claude Code 輸入 `/reload-plugins`。
- 已套用的專案：在專案根目錄跑 `awf init --target . --upgrade`，再用 `/agent-workflow:settings-missing` 補新版多出來的設定。
- 目前只支援 macOS arm64（Apple Silicon）。

### 這一版的重點

- 自動駕駛可以每個 run 分開決定；代決 plan 時由工具核對〈需求對照〉，skeptic 另外在意思上檢查。
- 閘門可以列出這個 run 已記錄的決定（`awf save-run decisions`）；停下的段可以由人收尾（`awf save-run complete-halted`）。
- 重存某段後，排在後面、已完成的段會自動改成要重做，核准一起清掉。
- 守門對整條 shell 指令判斷寫入位置（重導、heredoc、直譯器內嵌程式、`cd` 之後的目錄）。
- 已核准的測試修改例外記在帳本（`awf exception`），test 段自動比對。
- 驗收證據綁 commit 與 tree，可選擇核對 CI 測的是同一棵樹。
- 新增 `awf worktree`（盤點與清理 worktree、建置目錄）、`awf recover`（列出疑似中斷的 run）、`awf queue`（合併佇列視圖）。

完整的功能說明見 [`README.md`](README.md)。
