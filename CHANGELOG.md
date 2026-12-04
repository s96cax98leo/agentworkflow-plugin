# 變更紀錄

這裡只記使用者看得到的行為與升級步驟。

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
