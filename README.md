# AgentWorkFlow

**繁體中文** | [English](README.en.md)

AgentWorkFlow 是一個 Claude Code plugin。裝好之後，你可以在自己的專案裡用一句話交代需求，由一組 agent 分工完成：調研、寫規格、平行實作、驗證、審查、寫 PR 說明。每一段做完會停下來，等你看過重點、核准了才往下走。推送、開 PR、合併這類收不回來的動作，一律等你當下同意。

適合：
- 用 Claude Code 開發，想把「需求 → 規格 → 實作 → 驗證 → PR」交給 agent 跑，但每個關卡要自己把關的人。
- 想讓會議紀錄、PR 審查、上游變動分析、demo 前檢查也有固定做法的團隊。

它只管**工作流程**。測試要不要先寫、commit 格式、分支命名、PR 大小這些做法由你決定，套用時會一題一題問你。

這份說明分兩大部分：[一、安裝](#一安裝)（裝 plugin、套用到專案、更新）與 [二、使用](#二使用)（每一項功能怎麼用）。最後是速查、疑難排解與參考。

## 目錄

| 部分 | 內容 |
|---|---|
| [一、安裝](#一安裝) | 需求、安裝 plugin、確認裝好、套用到專案、套用時會問什麼、init 的選項、更新與升級、移除、Windows 與其他平台 |
| [二、使用](#二使用) | 入口總覽、開發一個需求、需求類型、閘門與人的決定、自動駕駛、推送與合併、結案與收尾、事件處理、進度與成本、中斷與接手、多需求排程、知識庫與知識圖、規格層、交付文件、測試例外與驗收證據、測試與 CI 分層、自訂流程、加自己的 agent、守門、網站分析與方案辯論、其他工具 |
| [常見情境速查](#常見情境速查) | 「我想…打什麼」對照表 |
| [疑難排解](#疑難排解) | 症狀與處理方式 |
| [進一步閱讀](#進一步閱讀) | 各主題的詳細文件 |
| [參考：角色、workflow 與 command](#參考角色workflow-與-command) | 全部 agent、workflow 與 command 名單 |

---

## 一、安裝

### 1. 需求

- **Claude Code**。流程用到 plugin 與 Workflow 工具。
- **作業系統**：plugin 內附的執行檔 `awf` 目前只有 **macOS arm64（Apple Silicon）**。Linux、Windows 與 Intel Mac 目前還不能用，之後的版本補上。
- **git**：必要。
- **gh**（GitHub CLI）：推送後開 PR、合併、讀 CI 狀態時需要；只做到 deliver 之前可以先不裝。
- **Node.js 18 以上**：乾跑驗證 workflow 腳本、或用 Codex 執行時需要，平常用不到。
- **Codex CLI**（選用）：想用 Codex 跑 SDLC 的段時才需要，見 [`docs/用Codex執行.md`](docs/用Codex執行.md)。

不需要 Python，也不用另外裝套件。

### 2. 安裝 plugin

每台機器做一次。在任何目錄開 Claude Code，輸入：

```
/plugin marketplace add s96cax98leo/agentworkflow-plugin
/plugin install agent-workflow@agentworkflow
/reload-plugins
```

也可以在終端機執行（效果相同，之後要在 Claude Code 裡跑 `/reload-plugins` 或重開）：

```bash
claude plugin marketplace add s96cax98leo/agentworkflow-plugin
claude plugin install agent-workflow@agentworkflow
```

- repo 是公開的，不用登入 GitHub。
- marketplace 名稱是 `agentworkflow`，plugin 名稱是 `agent-workflow`。
- 預設裝在使用者層級，之後在任何專案都能用。
- 命令列工具 `awf` 跟著 plugin 一起裝好，在 Claude Code 裡可以直接用（plugin 的 `bin/` 已在 PATH 上），不用另外安裝。

### 3. 確認裝好了

在 Claude Code 輸入 `/plugin`，看得到 `agent-workflow` 已啟用；再輸入 `/agent-workflow:doctor`。它只讀、不連網，檢查這些項目並附修法：

| 檢查項目 | 內容 |
|---|---|
| 環境 | git、gh、node 有沒有、版本夠不夠 |
| 版本 | plugin 版本、專案套用的版本（`.claude/teams/VERSION`）是否一致 |
| 安裝來源 | 同一個 plugin 有沒有從多個來源重複安裝 |
| hook | 能不能執行、有沒有重複註冊 |
| 專案設定 | `methodology.json`、`guard.config.json` 合不合格式 |
| 體檢 | 模型分級還是沿用主對話、知識庫沒建、需求來源在工作區外、最近的 run 沒走 `awf next` 等（只提示） |

專案還沒套用時，它會先問你要不要套用。

### 4. 在自己的專案套用

每個專案做一次。在專案根目錄開 Claude Code，輸入：

```
/agent-workflow:init-workflow
```

它會先看專案現況（有沒有 lint 指令、測試、spec 目錄、主線分支叫什麼），再一個主題一個主題問你。每題都有預設值，可以直接接受；偵測到的只是建議，你沒選就不會寫進設定。問完會把「設定對照表」（設定｜偵測到｜你的回答｜會寫成）唸給你確認，再寫入。答案存在 `.claude/teams/init-answers.json`，之後改設定時當成上次的答案。

**想先用預設值**：跟它說「先用預設值，之後再調」，它會改用 `awf init --target . --defaults`。之後要補設定，用 `/agent-workflow:settings-missing`（只問還沒設定的）或 `/agent-workflow:settings`（全部重問一輪）。

用預設值時，上游 repo、fork 這些值是空的；要推送或開 PR 之前要補上。

#### 會新增什麼

| 位置 | 內容 |
|---|---|
| `.claude/teams/` | 硬規則 `rules.md`、守門設定 `guard.config.json`、開發規範 `methodology.json`、schema、版本 `VERSION` 等 |
| `.claude/settings.json` | 沒有就新增；已經有的話深度合併，你的值優先 |
| `CLAUDE.md` | 沒有就新增；已經有的話只在結尾追加一行 `@.claude/teams/agent-workflow.CLAUDE.md` |
| `_tpm/runs/` | 每次執行的紀錄（位置可在套用時改） |

#### 不會動什麼

- 你原本的 `.claude/agents`、`skills`、`commands` 不碰。
- 已有的 `CLAUDE.md` 不覆寫，只追加一行。
- 守門規則只套用在這個 plugin 自己的 agent（`agent-workflow:` 開頭的），你原本的 agent 不受影響。
- 不 commit、不 push。要不要把這些檔案加進版控由你決定。

套用完再跑一次 `/agent-workflow:doctor` 確認沒有錯誤。

### 5. 套用時會問什麼

下面每個主題都可以之後單獨改：`awf init --target . --reconfigure <主題>`（或用 `/agent-workflow:settings`）。限制類的功能（讀取預算、去客戶化掃描、連結強制、交付文件、CI、自動合併）**預設都不啟用**，你明確說要才開。

| 主題 | 要確認的 | 沒回答時 |
|---|---|---|
| 開發規範（`methodology`） | 用哪份內建 profile 當基礎（`default` 或 `lightweight`）、要不要測試先行 | `default` |
| 慣例（`conventions`） | code style 檢查指令、commit 格式與檢查規則、分支前綴、落後主線怎麼跟上、PR 大小上限、文件格式 | 依 profile |
| 需求來源（`requirements`） | 需求從哪來：spec 檔、需求 JSON、指令、規格層 openspec | 依 profile |
| 限制文件（`constraints`） | 有沒有要 agent 遵守的文件；套用到哪些段、哪些路徑、要不要逐條對照、有沒有檢查指令 | 沒有 |
| 模型分級（`models`） | `inherit`（全部沿用主對話模型）、`auto`（依工作輕重分級，審查與合併有下限）、`fixed` | 依 profile |
| 讀取預算（`read_limits`） | 要不要限制 agent 的讀取量（建議先 `warn`） | 不啟用 |
| 平行處理（`parallelism`） | 超過幾個子任務拆子計劃、最多幾個子計劃、每波做完要不要停 | 依 profile |
| 去客戶化（`scrub`） | 要不要掃描客戶名稱等敏感字、規則檔放哪、什麼時候掃 | 不啟用 |
| 知識庫與知識圖（`knowledge`） | 知識庫來源；要不要建知識圖、流程要不要自動更新、跨 repo | 依 profile |
| 連結帳本（`links`） | 要不要記需求、規格、測試之間的連結；不齊時要不要擋自動核准 | 不擋 |
| 交付文件（`deliverables`） | 要不要產生交付給客戶的文件（細項之後用 `/agent-workflow:deliverables`） | 不啟用 |
| CI（`ci`） | 要不要產生專案的測試／lint CI 檔、跑哪些指令、哪些必過 | 不啟用 |
| build 修正迴圈（`build_loop`） | 修正時要不要只跑受影響的測試（test 段照舊全跑） | 關 |
| 合併方式（`auto_merge`） | `pr`（開 PR）或 `local`（本機合併）；blocking 問題要不要照建議先做；要不要啟用自動合併 | `pr`、不照建議、關 |
| 主 session 權限（`main_session`） | 你會不會在主 session 直接 push 主線、合併 PR | 不會 |
| hook 註冊（`hooks`） | 由 plugin 註冊，或寫進專案的 settings.json（Windows 建議後者） | plugin |
| 守門（`guard`） | 受保護分支、主線分支名、驗收測試目錄、文件目錄、spec 目錄、worktree 目錄 | 範本預設 |

### 6. init 的選項

通常由 skill 代你下指令；想自己下時參考這張表（在專案根目錄執行）：

| 選項 | 用途 |
|---|---|
| `awf init --target . --detect [--json]` | 只偵測、只印，不寫任何檔 |
| `--answers <答案檔>` | 用答案檔套用，不互動 |
| `--defaults` | 全部用預設值 |
| `--hooks plugin\|project` | hook 由 plugin 註冊或寫進專案（Windows 建議 project） |
| `--reconfigure [<主題>]` | 改已套用專案的設定；帶主題只改那一類；`--unset` 只補沒設定過的 |
| `--upgrade [--adopt-new-fields]` | plugin 更新後升級專案；`--adopt-new-fields` 補 profile 新欄位（既有值不改） |
| `--force` | 覆蓋模版檔（你的 `methodology.json`、`guard.config.json`、〈專案規則〉照樣保留） |
| `--overwrite-user-files` | 連你的設定檔也整份換成模版版本（只有要重設時才用） |
| `--with-merge-gate` | 放自動合併用的 merge gate CI（完成信任模型檢查清單後才加） |
| `--with-mcp` | 一併產生 `.mcp.json` |
| `--with-workflows` | 放 workflow 覆寫檔到 `.claude/workflows/`（要自己改範本時才用） |
| `--source <模版位置>` | 用自己 clone 的模版（開發中的版本） |

### 7. 更新 plugin 與升級專案

```bash
claude plugin update agent-workflow@agentworkflow
```

更新完在 Claude Code 裡輸入 `/reload-plugins`。只跑 `claude plugin marketplace update agentworkflow` 只會更新目錄清單，**不會**更新已安裝的 plugin。更新前建議先看 [`CHANGELOG.md`](CHANGELOG.md) 的〈破壞性變更〉與〈升級步驟〉。

plugin 更新後，已套用的專案**不會**自動跟著更新。開專案時版本不一致，SessionStart 會提示一行。升級步驟：

1. 在專案根目錄跑 `awf init --target . --upgrade`：模版檔換成新版，你的 `methodology.json`、`guard.config.json` 保留，只補新鍵。
2. 輸出會列出新版 profile 多了哪些欄位；看過、同意後加 `--adopt-new-fields` 重跑補上。
3. 跑 `/agent-workflow:settings-missing` 補新版多出來的設定主題。
4. 跑 `/agent-workflow:doctor` 確認。

### 8. 移除

- 停用或解除安裝 plugin：在 Claude Code 輸入 `/plugin`，選 `agent-workflow` 操作。
- 專案裡套用的檔案（`.claude/teams/`、`CLAUDE.md` 追加的那一行、`.claude/settings.json` 合併進去的 hook）要自己刪；`_tpm/runs/` 是執行紀錄，要不要留由你決定。

### 9. Windows 與其他平台

- plugin 目前沒有內附 Windows、Linux 與 macOS x64 的執行檔，這些平台還不能用；以下是之後支援時的注意事項。
- Windows 套用時建議選 hook 註冊在專案（`awf init --target . --hooks project`），init 會把執行檔的絕對路徑寫進 `.claude/settings.json`。
- 守門同時涵蓋 Bash 與 PowerShell 工具。背景見 [`docs/踩坑手冊.md`](docs/踩坑手冊.md) 第 16 節。

---

## 二、使用

### 1. 入口總覽

日常只要記住下面這些入口；流程細節由主 session 照 `awf` 的指示做。

| 入口 | 種類 | 用途 |
|---|---|---|
| `/sdlc <需求>` | command | 開發新功能、修 bug、改需求（走七段流程） |
| `/event <描述>` | command | 會議、上游變動、需求變動、決策落地、PR 審查、合併後監看等事件，自動判斷類型 |
| `/brief <簡報或任務編號>` | command | 照一份簡報或任務單做：拆工、平行處理、產出文件，程式部分轉 SDLC |
| `/demo-check <環境或分支>` | command | demo 前照腳本實測，列出會出包的地方與備援 |
| `/agent-workflow:tpm-team` | skill | 上面四支 command 背後的入口；也可以直接用自然語言交代 |
| `/agent-workflow:init-workflow` | skill | 套用到專案 |
| `/agent-workflow:settings`、`/agent-workflow:settings-missing` | skill | 全部重問一輪、只補還沒設定的 |
| `/agent-workflow:doctor` | skill | 檢查安裝與設定 |
| `/agent-workflow:status` | skill | 看 run 跑到哪 |
| `/agent-workflow:cost` | skill | 看花了多少 token 與時間 |
| `/agent-workflow:kb` | skill | 查專案文件 |
| `/agent-workflow:deliverables` | skill | 設定與盤點交付文件 |
| `/agent-workflow:add-agent` | skill | 把自己的 agent 加進流程 |
| `/agent-workflow:correct` | skill | 把一次踩到的坑變成做不到的規則 |
| `/agent-workflow:awf` | skill | 不知道該下哪個 `awf` 指令時問它 |
| `/agent-workflow:team-debate` | skill | 比較兩三個方案 |
| `/agent-workflow:site-report <網址>` | skill | 分析一個網站（技術、基礎設施、商業模式、效能、競品） |
| `/agent-workflow:design-system-template` | skill | 建立專案自己的設計系統 skill 的範本 |

`awf` 每個子指令都有 `--help`；`awf save-run` 的每個子指令也認 `--help`，只印說明、不執行。

### 2. 開發一個需求（SDLC）

以虛構的「示範客戶 ACME」為例：他們的訂單系統要加一個匯出功能。在專案裡輸入：

```
/sdlc 訂單列表加上「匯出 CSV」按鈕，匯出目前篩選後的結果，最多 1 萬筆；超過時提示縮小範圍
```

需求也可以給檔案路徑（例如 `plans/` 底下的需求檔）或 openspec 的變更名。

#### 先看計畫

主 session 不會馬上開工。它先列出：判斷的需求類型（新功能、bug、重構……）、要走哪幾段、預計派幾個 agent、有哪些不可逆動作。你回「開始」才會跑。需求有模糊的地方，它會用選項問你（2～3 個選項，附代價與建議），不會自己猜。

#### 七段流程

開發需求依序走 plan → design → build → sync → test → deliver → merge。不是每個需求都走滿：修 bug 不走 design、只改文件不走 test，第一段會建議類型，你在 plan 閘門確認。

| 段 | agent 做什麼 | 結束時你要做什麼 |
|---|---|---|
| plan | 調研需求、既有規格、相關程式；寫出 `intent.md`（要解決什麼、範圍、驗收方向）；另一個 agent 專門挑錯 | **閘門**：看 intent 重點、被挑出的問題、待決問題；確認需求類型 |
| design | 寫 spec（驗收條件）、plan、拆子任務與檔案所有權；太大就拆子計劃平行規劃 | **閘門**：看驗收條件、子任務與相依關係 |
| build | 子任務各開 worktree 平行實作，再依序合進整合分支 | 沒有閘門；卡住時會停下問你 |
| sync | 工具決定怎麼跟上主線（rebase、merge 或中轉分支） | 沒有閘門 |
| test | 在目前的 commit 逐條驗證驗收條件，檢查有沒有作弊（改測試、跳過測試）；有畫面或安全面時另加審查 | **閘門**：看 pass／fail／無法驗證，決定沒過的怎麼處理 |
| deliver | 多個面向審查整條分支，每則發現由另一個 agent 試著推翻；寫 PR 說明草稿 | **閘門**：看審查發現與 PR 說明；決定要不要推 fork、開 PR |
| merge | 預設關閉。啟用自動合併時，由合併 agent 對照需求與證據，工具判定通過才合併 | 沒啟用時，PR 由你或團隊在 GitHub 上審查、合併（見〈推送與合併〉） |

平行處理：design 太大時拆成多個子計劃由多個 agent 同時規劃再彙整；build 讓沒有相依的子任務各開 worktree 同時實作；test 有子計劃時分片同時驗證。門檻在 `methodology.json` 的 `parallelism`。子任務可以標「波次」，開了 `wave_pause` 時每一波做完停下來給你看。

某一段重跑後 commit 變了（例如 build 重跑），排在它後面、已經完成的段會自動標成過期（stale），核准清掉；流程從最早過期的那段接著跑，不會直接跳到後面的閘門。

#### 每一段留下什麼

一個 run 的所有紀錄都在 `_tpm/runs/<日期>-<事件>-<短名>/`：需求、每段的結果、核准紀錄、每個 agent 的執行紀錄與 `執行紀錄索引.md`。agent 的 log 一律寫在 run 目錄底下，不會散在 repo 裡。規格文件（intent、spec、plan、驗證報告）寫在目標 repo 的 `specs/<epic>/`。

### 3. 需求類型（recipe 與 modifier）

plan 段會建議需求類型（recipe），決定要走哪幾段、調研哪些角度、審查哪些面向；你在 plan 閘門確認後就鎖定。

| recipe | 適用 |
|---|---|
| `feature` | 新功能（走滿全部段） |
| `bugfix` | 修 bug（不走 design） |
| `change` | 改既有行為 |
| `hotfix` | 緊急修正（可設定專屬主線） |
| `refactor` | 重構，行為不變 |
| `deps` | 升級相依套件 |
| `docs` | 只改文件（不走 test；非 plan 閘門可自動核准） |
| `test-only` | 只補測試（非 plan 閘門可自動核准） |
| `perf` | 效能改善 |
| `spike` | 探索、驗證可行性 |
| `revert` | 還原先前的改動 |

modifier 疊在 recipe 上、只會加嚴：`ui`（一定做設計審查）、`security`（一定做安全審查）、`migration`（資料遷移）、`public_api`（對外介面）、`large`（大型改動）。帶 `security`、`migration`、`public_api` 的需求不能自動核准或代決。

- **升級**：需求比預期大時跟主 session 說，它用 `awf save-run escalate` 記下（只能加嚴；沒指定規模時保留原本的規模）。工具不會自動降級。
- **反查**：推送前工具依實際改動的檔案分類（程式、測試、文件、遷移、相依清單、agent 設定）反查，改動超出 recipe 的範圍就拒推。
- **自訂**：profile 的 `recipes` 與 `modifiers` 可以改或新增（每個 recipe 都一定有 plan 段）。

### 4. 閘門與人的決定

每個閘門，主 session 會在對話裡列出重點：

- 產出文件的重點（例如 intent 的範圍、spec 的驗收條件）。
- 挑錯的 agent 推翻了什麼。
- **缺件**：哪個 agent 沒交件。缺件不等於「沒有問題」，會明講並問你要不要重跑。
- 待決問題：要你決定的排在前面，一次問完。問你之前，主 session 會先在目前的 commit 確認問題還在。你之前已經答過的題目不會再問（列在「已決定」）；答過但 intent 或 spec 沒照做的，列為「決定未落實」。
- 審查發現指到的檔在審查之後又改過時，那則發現會標「位置已變動，先重驗」。
- 反作弊分開「發現」與「檢查過、沒問題」：只有「檢查過、沒問題」的結論，不算反作弊有發現。
- 改動檔類型和需求類型對不上的提早提示（design、test 存檔時算）。
- 執行紀錄索引的路徑：每個 agent 做了什麼、跑了哪些指令，都寫在 run 目錄裡，想深入看就打開。

你的回覆方式：

| 你想 | 怎麼回 |
|---|---|
| 核准 | 回「核准」。主 session 會用 `awf approve --run <run 目錄> <段> --by <你>` 記下是誰、什麼時候核准 |
| 回答待決問題 | 直接回答，例如「A，隱藏欄位不匯出」。答覆會記進決策記憶，之後的 agent 不會再問同一題；只差回答時不用重跑那一段 |
| 要修改 | 寫出要改什麼。「調整」不算核准：主 session 會先處理你的意見，改好再給你看一次 |
| plan 的答覆會改變 intent | 它會跑 plan 修正輪（`awf next --revise`）：只重寫 intent 與重新挑錯，不重做調研 |
| 退回 design | 說明哪裡要改，它會跑 design 的修正輪（`sdlc-design-revise`），只重做受影響的子計劃，改完再回到閘門 |
| 確認 agent 先照建議做的暫定做法 | 逐項確認或駁回；確認前不能推送、合併 |
| 略過某個卡住的子任務 | 說明理由；記下後 build 之後不能自動核准，推送要另外確認 |
| 取消需求 | 說「這個需求取消」。它會記錄取消，之後這個 run 不能再核准或推送 |

- plan 一律要人核准（除非你為這個 run 開了自動駕駛，見下一節）。其他閘門預設也等人；只有 `docs`、`test-only` 這類低風險需求，非 plan 的閘門會先試「政策核准」：工具讀實際內容（沒過的條目、反作弊發現、blocking 問題、嚴重發現、被推翻、缺件、停下），全部乾淨才通過，否則照常交人。
- 這個 run 記過的決定：`awf save-run decisions <run 目錄>`（唯讀）。全部決定在 `_tpm/runs/決策記憶.md`。
- **照建議先做**（預設關）：設 `decisions.auto_accept: recommended` 後，低風險的 blocking 問題由 agent 先照建議做、記成「未確認」，你之後再一次確認；plan 段與安全、遷移、對外介面類不適用。

**確保核准的是你本人**：可以在守門設定開 `human_decision_rules`，開啟後主 session 不能用人名執行要人決定的指令（核准、答覆阻擋性問題、確認合併、升級需求類型、取消、結案）。這些指令改由你自己在 Claude Code 的提示列用 `!` 開頭執行，或在自己的終端機執行；紀錄會寫下這次核准是經哪條路徑做的，結案摘要看得到。這個設定預設關閉，沒開時 `/agent-workflow:doctor` 會提示一次。限制與繞過見 [`SECURITY.md`](SECURITY.md)。

### 5. 自動駕駛

需求很明確、你不想每段都看時，可以讓主 session 代你核准（預設關閉）。

1. 在 profile 開 `decisions.autopilot`：`enabled: true`、`authorized_by`（授權的人）、`stages`（哪些閘門可以代決；沒寫＝design、test、deliver、merge，plan 要明寫）。
2. 設 `per_run: true` 時，每個 run 由你決定要不要開：在 plan 核准時加 `--autopilot`（跟主 session 說「這個 run 開自動駕駛」）。plan 重寫時自動駕駛跟著失效。
3. 代決的條件和政策核准同一套，全部由工具核對；另外一律拒絕：安全、遷移、對外介面類需求、自訂段、還沒確認的暫定做法、人工收尾過的段。
4. 代決 plan 另有條件：需求來源是檔案或 openspec（不是一句話）、intent 有〈需求對照〉表且每一列逐字對得回需求原文、沒漏沒多；挑錯的 agent 也會檢查對照在意思上對不對。
5. 遇到要人的情況（停下、問題沒答案）會通知你，等你處理。

推送、打 tag、`awf publish` 永遠要人。代決紀錄寫進結案摘要的〈代決〉一節；`awf save-run autopilot-log` 列出最近 run 的代決與被推翻的比例，給你定期抽查。

### 6. 推送與合併

deliver 核准後，主 session 會問你要不要推到 fork、要不要開 PR，**每一次都要你當下同意**（之前的同意不延伸到下一次）。同意後它用 `awf publish` 推送：推之前會掃 diff 有沒有機敏值，並確認前面每個閘門都已核准、需求類型反查沒有缺口。agent 不能推送、也不能核准 PR。

分支落後主線時，`sdlc-sync` 由 `awf sync-branch` 決定怎麼跟上：已跟上不動、沒推送、沒衝突且分支沒有合併 commit 就 rebase（有合併 commit 改 merge，rebase 會重放已解過的衝突）、已推送就 merge 主線、有衝突就從主線開中轉分支解衝突，再開新 PR 取代原 PR。head 變了一律重跑 test。

合併有三種情況：

- **啟用自動合併**：合併 agent（`dev-merge-steward`）逐條對照需求與驗證證據，`awf merge-gate` 複核 head、必要檢查、測試數、風險、每日上限、凍結旗標後判定通過才合併；不一致就開出新需求並退回 PR。啟用前要完成 [`docs/自動合併信任模型.md`](docs/自動合併信任模型.md) 的檢查清單，並在 GitHub 設好 ruleset 與 required check（`awf init --with-merge-gate` 放 CI 檔）。合併後由 `event-post-merge` 監看主線，歸因失敗、提出 revert 與凍結建議。
- **沒啟用、由人在 GitHub 合併 PR**：你合併之後，主 session 讀回 PR 狀態（`awf save-run pr-merged`），確認已合併、合併前的 head 等於審過的 commit，寫進稽核紀錄（和自動合併的紀錄分開標示），這個 run 才能結案。
- **不開 PR、在本機自己合併**（profile 設 `conventions.merge.mode: local`）：你合併之後，主 session 跑 `awf next --run <run 目錄> --confirm-merge --by <你>`，讓工具核對合併 commit 等於審過的內容。可以另外帶 CI 紀錄（`--ci-log <路徑>`），工具會核對它全綠、測的就是合併結果，不符就拒絕。專案在本機合併卻沒設 `local` 時，`/agent-workflow:doctor` 會提示。

### 7. 結案與收尾

- **結案**：`awf save-run close`。要有合併證據（PR 已合併或本機合併的稽核紀錄），只改 run.json 不能結案。取消用 `abandon`。
- **結案摘要**：結案或取消時寫 `<run>/archive/結案摘要.md`（每段結果、決定、代決、例外、連結），之後知識庫查得到。
- **工作區殘留**：結案時列出未追蹤的空目錄、被改過的已追蹤檔、還在 run 或 worktree 底下執行的程序，只列給你看，不自動刪。
- **知識圖**：結案時預設會重寫知識庫的 vault，有時限，超過只警告、結案照常完成；不想重寫就加 `--no-kg`。
- **收尾清單**（選填）：profile 的 `closeout` 列出合併之後還要做的事（重產衍生資料、人要手寫的文件）；全部完成才能結案。`awf save-run closeout-status` 看清單，`closeout-run` 執行有指令的項目，`closeout-done` 記錄人手寫的項目。
- **衍生工作帳本**：各段 agent 回報的「衍生工作」結案時併進 `_tpm/runs/derived-ledger.jsonl`，不自動編號。`awf save-run ledger-list` 列出未處理的，`ledger-set` 改狀態（開 run、不做、完成），`ledger-dup` 標重複。
- **合併之後併回規格**：用 openspec 時，merge 之後工具會給你看要併回的規格變更，同意才寫。

### 8. 事件處理

開發以外的事件用 `/event` 交代，主 session 判斷類型後跑對應的 workflow。形狀都是「多角度平行調研 → 挑錯 → 寫成文件」。

| 事件 | 怎麼叫 | 產出 |
|---|---|---|
| 會議（meeting） | `/event 整理這份逐字稿 <路徑>` | 會議摘要、決議、交辦、待決 |
| 決策落地（decision） | `/event 落實這個決定：…` | 影響範圍、要改的地方、轉 SDLC 的需求 |
| 需求變動（reqs-change） | `/event 需求改了：…` | 差異、影響、要重跑的段 |
| 上游變動（upstream） | `/event 上游 main 前進了／有新 PR` | 衝突預測、影響範圍、時間線 |
| demo 前檢查（demo-check） | `/demo-check <環境或分支>` | 照腳本實測的結果、會出包的地方、備援 |
| 簡報（brief） | `/brief <簡報檔路徑或任務編號>` | 拆工、平行處理、決策者版與研究版文件；程式子任務轉 SDLC |
| PR 審查（pr-review） | `/event 審 PR #12` | 依多個面向（規範、spec、bug、安全、設計、歷史）的建議，只留建議、不核准 |
| 合併後監看（post-merge） | `/event 合併後監看` | CI 失敗歸因、revert 提案、凍結建議 |

- 自訂事件類型：在 profile 的 `events` 加一筆定義（參數、調研角度、前後步驟、產出），同名時取代內建；brief、pr-review、post-merge、merge 不能蓋掉。
- 要寫程式的結論會整理成交接，轉成 `/sdlc` 的需求；衍生工作只列出來，不自己編號。

### 9. 看進度、成本與紀錄

| 想看 | 怎麼做 |
|---|---|
| 跑到哪了 | `/agent-workflow:status`（`awf watch --once`）；run 目錄的 `進度.md` 是給人看的進度頁 |
| 狀態列常駐一行進度 | 在 Claude Code 的 settings 設 `statusLine` 為 `awf statusline`（見 [`docs/監控與整合.md`](docs/監控與整合.md)） |
| 通知（Slack、推播等） | profile 的 `progress.notify` 設一個外部指令；只送段名、狀態這類欄位，不送需求內容 |
| 花了多少 token 與時間 | `/agent-workflow:cost`：依段、角色、模型加總，列出最花的 agent |
| 這個 run 記過哪些決定 | `awf save-run decisions <run 目錄>`（唯讀） |
| run.json 有沒有被手改 | `awf save-run events-check <run 目錄>`：每個 run 另有一份只附加的事件紀錄，每筆串著前一筆的雜湊；用它重算狀態和 run.json 比對，列出手改的欄位或斷鏈處（唯讀） |
| 給外部工具讀狀態 | `awf save-run status --json`、`<run>/progress.jsonl`（帶 `schema_version`，同版本內只加不改） |
| 查資料、整理閘門重點但不想佔主對話 | 跟主 session 說「派查詢員」：`awf-lookup` 只讀，可做診斷、閘門摘要、成本、交付盤點、設定體檢 |

### 10. 中斷、接手與清理

| 情況 | 怎麼做 |
|---|---|
| 額度用完或斷線，workflow 停住 | 恢復後請主 session「接著做」：它跑 `awf next --run <run 目錄>`。同一個 session 會從中斷處續跑；換 session 會整段重跑（plan 段沿用已完成的調研） |
| 不確定哪些 run 中斷了 | `awf recover`：唯讀列出疑似中斷的 run，並預測重跑會續跑或整段重跑；不會自己重跑 |
| 段停下了（halted） | 主 session 把原因與建議講給你聽；處理完跑 `awf next --run <run 目錄> --retry` |
| 段停下了，但你已在流程外修好 | 人工收尾：`awf save-run complete-halted <run 目錄> <段> --by <你> --at <時間> --commit <sha> --method <做法>`；之後 plan、design 以外的段都要人核准 |
| 換 session 或換人接手 | `awf handoff --run <run 目錄>` 寫 `接手摘要.md`，新的 session 先讀它。一個 run 結案後就開新 session，主 session 的 context 越長越貴 |
| worktree 佔磁碟 | `awf worktree status` 盤點（唯讀）；清理先 `awf worktree prune` 乾跑，確認後加 `--write --by <你>` 才真的刪 |

### 11. 多需求排程與合併順序

- **多需求排程**：在 `_tpm/runs/program.json` 寫下多個需求（epic）與相依，`awf program status` 列出每個的狀態與被誰擋住，`awf program next` 列出現在可以開工的與建議指令（唯讀）。
- **run 之間的相依**：開 run 時加 `awf start --after <另一個 run>`；被依賴的 run 還沒合併時，`awf next` 回 `waiting` 並說明在等誰。
- **合併佇列視圖**：`awf queue` 列出進行中的 run 落後主線多少、CI 證據是否過時、要不要重驗、相依能不能往下走（唯讀、不連網，只是提示，合併仍走 merge-gate）。
- **需求之間的矛盾**：`awf req-check <需求 ID>…` 檢查引用的需求期別不同、沒有驗收條件、引用不存在或已作廢、期別和排程表不同。

### 12. 知識庫與知識圖

- **知識庫**（`/agent-workflow:kb <問題>` 或 `awf kb query`）：對專案文件與歷次結案摘要做全文索引，先查到「哪個檔的哪幾行」再只讀那幾行，省 token。`awf kb build` 重建索引。
- **知識圖**（`awf kg build` 建圖）：把規格、文件、連結帳本與程式索引接成一張圖。`awf kg locate`（找位置）、`trace`（追溯需求到程式與測試）、`impact`（改了會影響什麼）、`neighbors`、`check`（斷掉的連結）、`export`（匯出成 Obsidian vault）。
- **流程自動用圖**：有圖時，plan、design、build、deliver 的資料包會多一節圖查到的相關位置，agent 少讀很多檔；沒有圖時一切照舊。`knowledge.auto` 可以讓每段開跑前自動更新圖、開 session 與每次提問時注入相關摘要、結案後重寫 vault。
- **跨 repo**：`knowledge.repos` 把別的 repo 也接進圖（對 agent 唯讀）。
- **只跑受影響的測試**：開 `build_loop` 後，build 修正迴圈用 `awf kg impact` 只跑受影響的測試。
- **更新員**：跟主 session 說「派更新員」：`awf-refresh` 只能重建知識庫索引、知識圖、交付文件目錄。
- **工具先定位**：plan 段會先用 `awf locate` 依需求的用詞在 repo 裡找相關檔案，文件類命中夠就不再派定位 agent。

### 13. 規格層（openspec）與連結

- 需求來源設成 `openspec` 時，plan 段核對 intent 對得上 proposal 的必要節，design、test 核對需求 id；子任務可以用穩定的規格 id 指向規格小節。
- `awf spec` 讀規格目錄、做 validate；`apply --write` 把變更併回現行規格（要人同意）。
- `awf spec-lint` 檢查 spec 裡結構化驗收條件的完整性。
- **連結帳本**：每段存檔時把需求、規格、測試、commit 之間的連結記進 `_tpm/runs/links.jsonl`；profile 的 `links.enforce` 開啟時，有缺口就不能自動核准。結案摘要列出這個 run 的連結。

### 14. 交付文件

要交給客戶的文件（需求規格、測試報告、操作手冊、變更紀錄等，型錄有八組、56 種）可以由流程一起維護。預設不啟用；沒有交付設定時流程完全不變。

1. `/agent-workflow:deliverables`：從情境組合、repo 實況或合約清單挑出要交哪些文件，確認後才寫入 `.claude/teams/deliverables.json`。
2. 之後每個需求的 design 段會在設計文件留對應小節，deliver 段只改受影響的小節並寫 `交付摘要.md`。
3. 結案前盤點：`awf deliverables status`（齊全、過期、缺原料、等人補）、`check`、`matrix`（需求追溯矩陣）、`export`。
4. 可以給每份文件或整份摘要指定範本（`template`、`summary_template`），小節照範本的標題。
5. 隱私規則只能加不能拿掉：追溯矩陣的證據只留檔名，核准者名字預設不寫。

說明見 [`docs/交付文件.md`](docs/交付文件.md)。

### 15. 測試修改例外與驗收證據

- **測試改不得**：agent 不能改已合併的測試來讓自己過。test 段會偵測已合併測試的改動，沒有例外就記成反作弊發現。
- **真的要改測試時**：你用 `awf exception add` 把「哪個檔、哪段、為什麼」記進例外帳本（`_tpm/runs/exceptions.jsonl`，只有人能記），再請主 session 重跑 test（`awf next --stage test --retry` 只重算工具欄位，不重派 agent）。`awf exception list` 列出現有例外。
- **驗收證據綁 commit**：每條驗收條件記下驗證時的 commit 與樹；profile 的 `evidence.unaffected_paths` 宣告的路徑以外沒變動時，才可以沿用上次的證據。
- **CI 樹核對**（選填）：`evidence.ci_tree_check` 開啟後，deliver 前用 `awf next --ci-checks <檔>` 帶入 CI 結果，CI 測的樹和要交付的樹不同就交人。

### 16. 測試與 CI 分層

- **分層是什麼**：把專案的測試分成幾層（例如 core、extended、release），每個 run 只跑重要的層，整合分支與主線再跑全量。這是選填功能，沒設定時所有輸出與原本逐字相同。
- **怎麼設定**：`/agent-workflow:init-workflow` 的 ci 主題會問分層；已 init 的專案用 `/agent-workflow:settings-missing` 只補這一題，或 `awf init --reconfigure ci` 重問 ci 主題。內建五個範本（`single-full`、`fast-pr-full-queue`、`smoke-schedule`、`by-path`、`rollup`）可選，指令要換成專案實際的測試指令。
- **test 段**：工具依改動檔與風險路徑算要跑的層；略過與沿用由工具記錄，閘門摘要列出跑了哪些、略過哪些與理由。開啟 `docs_only_rerun` 時，只改文件的變更只重跑文件層。
- **CI 檔**：`awf ci render` 不帶 `--write` 只乾跑、印出內容；有分層時每層一個 job，另有一個彙總 job（預設名稱 `ci-gate`）。`--write` 才寫檔，由人或主 session 做。`awf ci check --json` 唯讀，列出三個開關的狀態。
- **隔離區**（`switches.quarantine`）：不穩定的測試只能由人放進隔離區，要附負責人、到期日與理由。過期而沒有解除的隔離，會讓政策核准被拒絕。
- **驗收測試只當證據**（`switches.acceptance_as_evidence`）：驗收測試可以不合併，改封存在 run 裡並綁雜湊；`awf ci acceptance list` 與 `verify` 唯讀核對。
- **延後層失敗**：排程或合併後的層失敗時，`awf ci attribute` 唯讀地二分找出可能的元凶，並提出 `git revert` 的回退方案，工具本身不執行。
- **退回**：從 profile 的 `ci` 拿掉分層相關欄位，再跑一次 `awf ci render`，就回到原本的行為。
- 細節與欄位表見 [`docs/測試與CI分層.md`](docs/測試與CI分層.md) 與 [`docs/自訂與擴充.md`](docs/自訂與擴充.md)。

### 17. 自訂流程

開發規範與慣例都在 `.claude/teams/methodology.json`（profile）。改了下一段開跑就生效，不用重跑任何指令。常用的設定：

| 想調整 | profile 欄位 |
|---|---|
| 各段做法（產出文件、測試時機、驗證方式） | `stages`（例：`stages.build.test_first`、`red_baseline` 每層開工前先取紅燈基線） |
| commit、分支、PR 大小、文件格式、跟上主線的方式 | `conventions` |
| 改完程式先跑的快速檢查、提交前檢查 | `conventions.quick_check`、`pre_commit_check` |
| 某些需求類型用不同主線（例 hotfix 用 main） | `conventions.branch.bases` |
| 本機合併 | `conventions.merge.mode: local` |
| 模型分級 | `models`（`inherit`、`auto`、`fixed`；審查與合併有內建下限，改不掉） |
| agent 要遵守的文件 | `constraints`（套用的段、路徑、要不要逐條對照、檢查指令） |
| 需求類型 | `recipes`、`modifiers` |
| 平行處理門檻、波次 | `parallelism` |
| 自訂段 | `flow`：在七段之間插入自己的段（例：法遵審查），用腳本或步驟引擎定義，可設人核准或政策核准 |
| 自訂事件 | `events` |
| 從內建 profile 繼承再改幾項 | `extends` |
| 派工單語言 | `prompt_lang`（`zh-TW`、`en`）、`prompt_overrides` |
| 讀取量與輪數上限 | `limits`（`mode`、`turns`；預設讀取不限、輪數超過 50 只提醒） |
| 去客戶化掃描 | `scrub`（之後用 `awf scrub` 掃） |
| 專案的測試／lint CI | `ci`（`awf ci render` 預覽、`--write` 寫 `.github/workflows/`） |
| 合併之後還要做的事 | `closeout` |

- **自訂腳本**：design、build、deliver 三段可以用自己寫的 workflow 腳本（`awf next --script <檔>`），`awf script check` 先做靜態檢查；自訂腳本跑出來的結果一律要人核准。
- **覆寫範本**：`awf init --with-workflows` 放範本到 `.claude/workflows/`，改完跑 `awf build`；結果同樣要人核准。
- **計畫 checklist**：`awf checklist check <檔>` 照每項的驗證指令實際執行結果打勾。

完整欄位表見 [`docs/自訂與擴充.md`](docs/自訂與擴充.md)。

### 18. 加自己的 agent、把教訓變規則

- **加自己的 agent**：`/agent-workflow:add-agent`。可以把團隊自己的審查或調研 agent 加進 plan、design、test、deliver 任一段，和內建 agent 平行派出；它會先在守門設定登記要套用哪個唯讀角色的規則。build 與 merge 段不開放。
- **把教訓變規則**：`/agent-workflow:correct`。從一次真實的錯誤出發，選最高可行的強制層級（工具、schema、hook、測試、文件），用舊錯誤證明擋得住，並在 `rules.md`〈專案規則〉維護「規則 ↔ 強制方式」對照表。
- **設計系統**：`/agent-workflow:design-system-template` 是範本，複製成專案自己的設計系統 skill；`awf tokens check` 掃寫死的色碼、`awf tokens verify` 核對 tokens 和正本一字不差。

### 19. 守門（hook）

plugin 註冊了幾個 hook，在 agent 動手前檢查。它只套用在這個 plugin 的 agent，你自己的 agent 與主 session 預設不受影響。

| 擋下的事 | 說明 |
|---|---|
| 推送、合併、核准 PR | agent 不能 push、`gh pr merge`、`--approve`、呼叫 GitHub API 寫入；只有啟用自動合併時合併 agent 在閘門通過後能合併 |
| 寫上游、推受保護分支 | 上游一律唯讀 |
| 越權寫檔 | 每個角色只能寫自己的範圍（例：實作的 agent 不能改驗收測試與回歸基準、審查的 agent 只能寫紀錄） |
| 讀機敏檔 | `.env`、金鑰、憑證，主 session 也擋 |
| 改流程資料 | run.json、核准紀錄、決策記憶、例外帳本、CI 檔、workflow 腳本 |
| 交件格式 | agent 結束時驗證交件信封 |

- hook 跑不起來（找不到執行檔、逾時）時放行，不鎖死你；要更嚴就用 `--hooks project`。
- 主 session 要 push 主線或合併 PR：`awf init --target . --reconfigure main_session` 放寬主 session 的限制（上游 repo 一律擋）。
- hook 只是本機的減速帶，真正的信任邊界在 GitHub 的 ruleset 與 required check。見 [`SECURITY.md`](SECURITY.md)。

### 20. 網站分析與方案辯論

- **網站分析**：`/agent-workflow:site-report <網址>` 派 5 個分析 agent 平行作業（技術架構、基礎設施、商業模式、效能、競品），交叉驗證後合成總報告。也可以只做一面：`/agent-workflow:web-recon`（技術棧）、`/agent-workflow:infra-forensics`（基礎設施）、`/agent-workflow:bizmodel-teardown`（商業模式）、`/agent-workflow:perf-audit`（效能）、`/agent-workflow:competitive-intel`（競品）。
- **方案辯論**：`/agent-workflow:team-debate`。每個方案一位 agent 負責並互相挑戰，最後彙整成比較表；適合寫 ADR、做給決策者的取捨。

### 21. 其他工具

| 工具 | 用途 |
|---|---|
| `awf run-brief --log <檔> -- <指令>` | 跑長輸出的指令，完整輸出寫進 log，終端只印重點 |
| `awf render --all --out <目錄>` | 產生全部 workflow 腳本來看 |
| `awf recipe` | 看某種需求要走哪些段、用什麼模型 |
| `awf golden` | 跑專案的 golden-set（交件格式的正例與反例） |
| `awf check-agents`、`check-envelope`、`check-rules` | 檢查 agent 檔、交件信封、產出有沒有違反 rules.md |
| `awf <子指令> --selftest` | 各工具的自我檢查 |

更多寫法見 `/agent-workflow:awf` 與 [`plugin/skills/awf/reference/指令.md`](plugin/skills/awf/reference/指令.md)。

---

### 22. 用 Codex 執行（選用）

plan 到 deliver 的段可以改用 Codex CLI 跑：`awf next` → `awf codex run --run <run>` → `awf done` → 人核准。先在 profile 設 `models.codex`。用 Codex 跑的段一律由人核准；事件、merge、自訂段、自訂腳本與 Windows 不支援。用 Codex 跑會把 repo 內容送給 OpenAI。安裝、設定、限制與守門見 [`docs/用Codex執行.md`](docs/用Codex執行.md)。

## 常見情境速查

| 我想 | 打什麼 |
|---|---|
| 開發新功能、修 bug、改需求 | `/sdlc <需求描述或需求檔路徑>` |
| 照一份任務單或簡報做 | `/brief <簡報檔路徑或任務編號>` |
| 整理會議逐字稿、處理上游變動、需求更新、決策落地、審 PR | `/event <描述>`（自動判斷事件類型） |
| demo 前照腳本實測、列出會出包的地方 | `/demo-check <目標環境或分支>` |
| 把測試分層、讓 PR 跑快一點、隔離不穩定的測試 | `/agent-workflow:init-workflow`（ci 主題），或 `/agent-workflow:settings-missing` |
| 看 run 跑到哪 | `/agent-workflow:status` |
| 看花了多少 token 與時間 | `/agent-workflow:cost` |
| 列出這個 run 記過的決定 | `awf save-run decisions <run 目錄>`（唯讀） |
| 看 worktree 佔了多少磁碟、能不能清 | `awf worktree status`（唯讀）；清理先 `awf worktree prune` 乾跑，確認後加 `--write --by <人>` 才真的刪 |
| 需求比預期大，要升級需求類型 | 跟主 session 說；它用 `awf save-run escalate` 記下（只能加嚴；沒指定規模時保留原本的規模） |
| agent 提交前先跑我們自己的檢查 | 在 profile 設一條「提交前檢查」指令：build 與 test 修正輪的 agent 提交前先跑，沒過就不提交、停下問你 |
| 這個 run 全部交給主 session 代決 | 開自動駕駛（見〈自動駕駛〉），plan 核准時說「這個 run 開自動駕駛」 |
| 已合併的測試真的要改 | `awf exception add` 記例外，再重跑 test |
| 幾個需求排先後、看誰擋住誰 | `awf program status`、`awf queue` |
| 查專案文件裡哪裡有寫 | `/agent-workflow:kb <問題>` |
| 改了會影響哪些程式與測試 | `awf kg impact`（要先 `awf kg build`） |
| 檢查安裝與設定 | `/agent-workflow:doctor` |
| 改設定（全部重問／只補沒設定的） | `/agent-workflow:settings`／`/agent-workflow:settings-missing` |
| 把自己的 agent 加進流程 | `/agent-workflow:add-agent` |
| 把一次踩到的坑變成做不到的規則 | `/agent-workflow:correct` |
| 設定或盤點要交給客戶的文件 | `/agent-workflow:deliverables` |
| 比較兩三個方案 | `/agent-workflow:team-debate` |
| 分析某個網站（技術、基礎設施、商業模式、效能、競品） | `/agent-workflow:site-report <網址>` |
| 不知道該下哪個 `awf` 指令 | `/agent-workflow:awf <想做的事>` |
| plugin 更新後，升級已套用的專案 | 先更新 plugin，再在專案根目錄跑 `awf init --target . --upgrade`，接著 `/agent-workflow:settings-missing` 補新設定 |

## 疑難排解

| 症狀 | 怎麼辦 |
|---|---|
| 裝好了但打 `/sdlc` 沒反應、看不到 agent | 輸入 `/reload-plugins` 或重開 Claude Code；再用 `/plugin` 確認 `agent-workflow` 已啟用 |
| 在某個專案看不到 plugin | 當初可能裝在專案層級。改用 `claude plugin install agent-workflow@agentworkflow --scope user` |
| `Cannot add marketplace "agentworkflow": its source doesn't match…` | 這台機器之前用別的來源（例如本機資料夾）加過同名 marketplace。先 `claude plugin marketplace remove agentworkflow`，再重新 add 與 install |
| 更新了 plugin 但行為沒變 | 確認跑的是 `claude plugin update agent-workflow@agentworkflow`（不是 marketplace update），再 `/reload-plugins`；專案另外要 `awf init --target . --upgrade` |
| 主 session 說專案還沒套用 | 跑 `/agent-workflow:init-workflow` |
| 指令被 hook 擋下 | 多半是刻意的：agent 不能推送、合併、核准 PR、寫上游、讀 `.env` 與金鑰。訊息會說明原因。如果是你自己在主 session 要 push 主線或合併 PR，可以用 `awf init --target . --reconfigure main_session` 放寬主 session 的限制（上游 repo 一律擋） |
| 額度用完或斷線，workflow 停住 | 等額度恢復後，在主 session 停掉那個 workflow，請它「接著做」：它會跑 `awf next --run <run 目錄>`。同一個 session 會從中斷處續跑，已完成的 agent 不重跑；換了 session 會整段重跑（plan 段沿用已完成的調研）。這一段若已停下（halted），處理完原因後跑 `awf next --run <run 目錄> --retry`；停下之後你記了新的決定、或這次要做的子任務和上次不同時，不會從中斷處續跑，而是依新的決定整段重跑，不重播舊結果（訊息會說明原因） |
| 段停下了（halted），但你已經在流程外自己修好、不想重跑 | 告訴主 session 要人工收尾，它在你同意後跑 `awf save-run complete-halted <run 目錄> <段> --by <你> --at <時間> --commit <sha> --method <做法說明>`。原本停下的結果保留作紀錄，該段改成完成；之後 plan、design 以外的段都要人核准，不能自動核准或代決 |
| 主 session 說找不到 workflow 的回傳 | 錯誤訊息會列出最近一次排程的段名與腳本。把 Workflow 的輸出存成檔，用 `awf done --run <run 目錄> --output <檔>`；Workflow 原本的輸出格式（外層 `summary`、`result`）可以直接給。這樣存的結果算手動給的，要人核准 |
| 人在 GitHub 合併了 PR，run 卻結不了案 | 讓主 session 跑人合併 PR 的確認（`awf save-run pr-merged`）：它讀回 PR 已合併、合併前的 head 等於審過的 commit，寫進稽核紀錄後就能結案 |
| 結案被拒絕，說收尾項目沒完成 | `awf save-run closeout-status <run 目錄>` 看缺哪一項，用 `closeout-run` 或 `closeout-done` 補上 |
| test 段說改了已合併的測試 | 改動是必要的話，用 `awf exception add` 記例外後重跑 test；不是的話讓 agent 改程式、不改測試 |
| 自動核准或代決被拒絕 | 訊息會列原因（未通過條目、反作弊發現、決定未落實、人工收尾、非標準結果等）；照常由人看過後核准 |
| 要換 session 或換人接手 | 跑 `awf handoff --run <run 目錄>`，會寫一份 `接手摘要.md`；新的 session 先讀它再繼續 |
| 懷疑某個 workflow 中途停住（額度用完、斷線） | 跑 `awf recover` 唯讀列出疑似中斷的 run，並預測重跑會續跑或整段重跑；不會自己重跑，由人決定 |
| 不確定哪裡設錯 | `/agent-workflow:doctor`，照每一項的修法做 |

## 進一步閱讀

| 想知道 | 看這裡 |
|---|---|
| 評估或導入前的整體介紹：能做什麼、怎麼把關、有什麼限制 | [`docs/產品說明書.md`](docs/產品說明書.md) |
| 整套工作方式：角色、閘門、派工、信封 | [`docs/開發模式總覽.md`](docs/開發模式總覽.md) |
| SDLC 每一段的細節 | [`docs/ai-native-sdlc.md`](docs/ai-native-sdlc.md) |
| 完整的套用範例（含 build 途中要你決定、test 有一條無法驗證、只推 fork 不開 PR） | [`docs/套用範例.md`](docs/套用範例.md) |
| 系統設計的做法 | [`docs/系統設計方法.md`](docs/系統設計方法.md) |
| 事件處理（會議、上游、PR 審查等） | [`docs/事件處理.md`](docs/事件處理.md) |
| 開發規範 profile、需求類型分流（recipe）、自訂段、加自己的 agent、佔位符、init 選項、升級 | [`docs/自訂與擴充.md`](docs/自訂與擴充.md) |
| 派工單與交件信封格式 | [`docs/agent-協作規則.md`](docs/agent-協作規則.md) |
| 自動合併：防線、啟用前檢查清單 | [`docs/自動合併信任模型.md`](docs/自動合併信任模型.md)、[`docs/adr-agent-auto-merge.md`](docs/adr-agent-auto-merge.md) |
| 交付文件 | [`docs/交付文件.md`](docs/交付文件.md) |
| 測試分層、CI 範本、隔離區、延後層歸因 | [`docs/測試與CI分層.md`](docs/測試與CI分層.md) |
| 進度、成本、通知、多需求排程、合併佇列視圖（`awf queue`） | [`docs/監控與整合.md`](docs/監控與整合.md) |
| 知識圖與規格層 | [`docs/知識圖.md`](docs/知識圖.md)、[`docs/規格層.md`](docs/規格層.md) |
| 從 0.x 升級到 1.0 | [`docs/升級到1.0.md`](docs/升級到1.0.md) |
| 實戰踩過的坑 | [`docs/踩坑手冊.md`](docs/踩坑手冊.md) |
| 參考過的外部 plugin | [`docs/參考-pstack.md`](docs/參考-pstack.md) |
| 各版變更 | [`CHANGELOG.md`](CHANGELOG.md) |
| 安全政策與漏洞回報 | [`SECURITY.md`](SECURITY.md) |

設計上的幾個重點：閘門由不含 LLM 的工具 `awf` 用實際資料判定，不採信 agent 自己說「通過了」；寫的 agent 不驗、驗的 agent 不改；hook 只是本機的減速帶，真正的信任邊界在 GitHub 的 ruleset 與 required check。

## 參考：角色、workflow 與 command

**角色**（14 個核心角色、6 個網站分析 agent、2 個資料助手）：

| 組 | 角色 | 職責 |
|---|---|---|
| SDLC | `dev-spec-author` | 寫 intent、spec、plan，拆子任務與檔案所有權 |
| | `dev-acceptance-tester` | 依驗收條件寫測試，只寫測試 |
| | `dev-implementer` | 在自己的 worktree 實作一個子任務 |
| | `dev-integrator` | 把子任務分支合進整合分支、跟上主線 |
| | `dev-verifier` | 逐條驗證並做反作弊檢查，只回報 |
| | `dev-design-reviewer` | 有畫面改動時用瀏覽器實測設計與無障礙，只審不改 |
| | `dev-security-reviewer` | 有安全面時做安全審查，只審不改 |
| | `dev-merge-steward` | 對照需求與證據，閘門通過才合併；永遠不核准 PR |
| | `dev-release-watcher` | 合併後監看，歸因失敗、提出 revert 與凍結建議 |
| 事件 | `tpm-planner` | 把事件拆成子任務與相依圖；在 plan 段判斷需求類型 |
| | `tpm-researcher` | 針對一個問題調研，結論附出處；另有上游分析模式 |
| | `tpm-reviewer` | 審查 PR 或分支，只留建議；deliver 段審整條分支 |
| | `tpm-skeptic` | 專門反駁別人的發現，不確定就判反駁成立 |
| | `tpm-writer` | 把定稿的素材寫成文件 |
| 網站分析 | `tech-architect`、`infra-analyst`、`biz-analyst`、`perf-auditor`、`competitor-scout`、`lead-synthesizer` | 技術架構、基礎設施、商業模式、效能、競品，最後合成總報告 |
| 資料助手 | `awf-lookup`、`awf-refresh` | 查詢員（唯讀，整理 run 狀態、閘門重點、成本）與更新員（重建知識庫索引、知識圖） |

另有 2 個舊名薄殼，相容一版、下一版移除：舊名 `dev-pr-reviewer` 已併入 `tpm-reviewer`，舊名 `tpm-upstream-analyst` 已併入 `tpm-researcher`。

**workflow**（13 支 workflow，由 `awf next` 逐段產生、主 session 執行）：

- SDLC：`sdlc-plan`、`sdlc-design`、`sdlc-design-revise`、`sdlc-build`、`sdlc-sync`、`sdlc-test`、`sdlc-deliver`、`sdlc-merge`
- 事件：`event`（會議、決策落地、demo 前檢查、需求變動、上游變動共用）、`event-brief`、`event-pr-review`、`event-post-merge`
- 自訂段：`flow-steps`。內建範本也開始改用同一套步驟引擎定義，已有一支試點完成，派工內容與原本相同。

**command**（4 支 command）：`/sdlc`、`/event`、`/brief`、`/demo-check`。其他功能都是 skill，用 `/agent-workflow:<名稱>` 叫用。

## 授權

plugin 的文字檔（agents、skills、commands、workflow 範本、scaffold、文件）用 MIT，見 [`LICENSE`](LICENSE)。執行檔 `awf`（`plugin/bin/`）可以免費使用，但不能再散佈、修改或反組譯，見 [`LICENSE-BINARY`](LICENSE-BINARY)；原始碼不公開。
