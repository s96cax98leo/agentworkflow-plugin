# 變更紀錄

這裡只記使用者看得到的行為與升級步驟。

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
