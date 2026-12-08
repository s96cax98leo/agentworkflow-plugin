# 變更紀錄

這裡只記使用者看得到的行為與升級步驟。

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
