# 用 Codex 執行

SDLC 的段平常由 Claude Code 的 Workflow 執行。想改用 Codex CLI 跑其中某一段時，用 `awf codex run` 取代「執行 Workflow」那一步；排段（`awf next`）、存檔（`awf done`）與人核准照舊。這是選用功能，不用 Codex 的人什麼都不必改。

用 Codex 跑會把 repo 內容送給 OpenAI，開始前先看〈資料外送〉。

## 安裝

需要：

- Codex CLI（套件名 `codex-cli`），版本 `0.171.0-alpha.13` 以上。守門只在 macOS 上用這個版本實測過；更新的版本不擋，但鍵名或行為改了會在開跑前的確認被拒絕。
- 登入由 Codex 自己處理（照 Codex 的說明登入）。`awf` 不讀你的登入憑證：`CODEX_HOME` 底下只讀 `hooks.json`。
- Node.js（`node` 在 PATH 上）：用來執行 workflow 腳本。
- 專案已經 `awf init` 過（已套用的專案先 `awf init --upgrade`），目標 repo 是專案根底下的 git repo。

`codex` 不在 PATH 上時，用環境變數 `AWF_CODEX_BIN` 指定執行檔。

## 設定

改專案的 `.claude/teams/methodology.json`。

### 模型（必填）

`models.codex` 的三個等級都要設，沒有預設值，也不能寫 `inherit`。

| 欄位 | 意思 |
|---|---|
| `models.codex.light` | light 等級用的 Codex 模型名 |
| `models.codex.standard` | standard 等級用的 Codex 模型名 |
| `models.codex.strong` | strong 等級用的 Codex 模型名 |

缺任何一項時 `awf codex run` 直接停下、指出缺哪一項，不派任何 agent。`models.mode` 是 `inherit`（或沒有 `models`）時分不出等級，一樣停下。`models.tiers` 裡兩個等級對到同一個模型時，`models.codex` 的這兩個等級也要相同。

### 併發與逾時（選填）

| 欄位 | 預設 | 範圍 |
|---|---|---|
| `limits.codex.max_parallel` | 3 | 1–16 |
| `limits.codex.agent_timeout_seconds` | plan、design、deliver 900；build、sync、test 1800 | 60–7200 |
| `limits.codex.stage_timeout_seconds.<段>` | 沒有（沿用上一列） | 60–7200 |

逾時是每一次派工的上限。個別段的值優先於 `agent_timeout_seconds`；design 的修正輪用 `design` 的值。

```json
{
  "models": {
    "codex": {"light": "acme-mini", "standard": "acme-standard", "strong": "acme-large"}
  },
  "limits": {
    "codex": {
      "max_parallel": 3,
      "agent_timeout_seconds": 900,
      "stage_timeout_seconds": {"build": 1800, "test": 1800}
    }
  }
}
```

上面是要加進既有 `models`、`limits` 的部分，模型名是虛構的，換成你的帳號能用的名稱。

## 使用

支援七支腳本：`sdlc-plan`、`sdlc-design`、`sdlc-design-revise`、`sdlc-build`、`sdlc-sync`、`sdlc-test`、`sdlc-deliver`。

開跑前先 `git fetch`，讓本機有主線的遠端分支（例如 `origin/main`）：agent 不能上網，缺了它 plan 段開不了 worktree、會停下交人。

順序：

1. `awf next --run <run>` 排好一段。
2. `awf codex run --run <run>`（不要再用 Workflow 執行同一支腳本）。
3. `awf done --run <run>` 存檔。
4. 人核准（見〈限制〉）。

`awf codex run` 的參數：`--run <run 目錄>`（必填）、`--project-dir <專案>`、`--allow-user-hooks`（見〈限制〉）。結束碼 0 是跑完，1 是拒絕或停下，2 是參數不對。每次執行的摘要寫在 `<run>/.codex/<session>/summary.json`：派出的 agent 數、缺件、token 數、停下原因。plan、design、build、sync 段結束時，epic worktree 還有沒 commit 的檔會提醒並列在 `uncommitted`：agent 可能漏了 commit，請看過後自己 commit，再排下一段。

如果停下的原因是「`.git` 的設定或 hooks 被改過」，或「不是目標 repo 的 git worktree」「有內嵌的 repo」「還有背景行程」「背景行程結束不了」，先用文字編輯器看 `.git/config`、`.git/hooks`，以及 epic worktree 自己的 `.git` 與裡面的內嵌 repo，確認乾淨之前不要在這個 repo 跑 `git status`、`git add`，也不要再跑 `awf`：git 會執行設定裡指定的程式，而且是在沙箱外。這時 `uncommitted` 是 `null`，表示沒有檢查。專案有用 git filter（例如 git-lfs）時，`uncommitted` 可能多列幾個其實沒改的檔：執行器檢查時不執行 filter。

### 失敗與重試

- agent 失敗、逾時或交件不合格：先升一級模型重派一次，仍失敗才列缺件。不重派的情況（例如 `dev-integrator`、已是最高等級）直接列缺件。
- 服務類錯誤（限流、斷線、額度用完、伺服器 5xx）：改用同一個模型退避重試，不升級。`dev-integrator` 有副作用，不重試。重試仍失敗累計 3 次（中間任何一次成功就歸零）時整段停下。
- 整段停下時：
  - build 段以外不寫 workflow 紀錄，處理原因後 `awf next --retry` 重跑。
  - build 段會盡量把已整合的子任務寫進紀錄：訊息有提示時，先 `awf done`，再 `awf next --retry`。
  - build 段寫不出紀錄時，可能已有子任務合進整合分支，請人核對整合分支與各子任務分支後照既有的交人方式處理；工具不推算。

## 限制

### 守門的範圍

- 這套守門只套用在 `awf codex run` 派出的 agent。Codex 的主對話（你自己開的 Codex）不受這套守門保護。
- agent 只能用 shell 與改檔工具：不能上網、不能派子 agent，也不能自己再執行 `codex`。
- hook 只看指令文字。萬用字元拼出的機敏檔名、遞迴搜尋掃到機敏檔、執行既有腳本間接做事，都擋不住。沙箱擋寫入，不擋讀檔。

### 不支援

- Windows，以及 macOS、Linux 以外的系統（查不到 agent 留下的背景行程，段會停下、不採用結果）。
- 自訂段（profile 的 `flow`）與用步驟宣告的段（`flow-steps`）。
- 自訂腳本（`awf next --script`）、覆寫的腳本，以及 `awf next` 產生後被改過的腳本。
- `sdlc-merge` 與事件類的 workflow。
- 要跑的那一段用到擴充 agent，或用 `roles` 換了角色時，那一段不能用 Codex（其他段照常）。

以上情況 `awf codex run` 會拒絕並說明，改用 Claude Code 跑那一段。

### 核准

- 用 Codex 跑的段一律由人核准：不能政策核准，也不能由自動駕駛代決或照建議先做。
- 用 Codex 跑過 build、sync 或 test（寫過程式）之後，涵蓋它的測試閘門也由人核准；沒有 test 段的需求類型是 deliver。
- 要解除標記，只有同一段整個用 Claude Code 重跑、由 `awf done` 從它的紀錄取得結果；「寫過程式」的記錄不會拿掉。
- 設計審查的截圖不保存，需要截圖佐證的驗收條件會列為「未驗證」。閘門上請自己看畫面。

### 執行環境

- 驗證、安全審查與設計審查的 agent（dev-verifier、dev-security-reviewer、dev-design-reviewer）在專案的拋棄式副本裡工作（放在家目錄的 `.cache/awf-codex/`，用完刪除）。副本不含機敏檔與建置目錄，也不能上網，所以相依要事先在本機快取。它們要寫的報告由 `awf` 依交件內容代寫；副本之外只寫得到該段的 `logs/`。
- 沙箱內不使用 sccache 這類編譯 wrapper（`RUSTC_WRAPPER` 設成空字串）。
- sync 段：`awf` 先在沙箱外把主線的 remote 抓成本機鏡像，抓不到就停下。remote 網址直接帶帳號密碼或 token 時 sync 段拒絕開跑，要改用 git 的憑證管理工具（例如 `git config credential.helper`）。
- 核對範圍依派工方式不同，三種分開看：
  - 副本派工（上面三個在拋棄式副本裡跑的 agent）：開跑前後核對正本的 HEAD、未提交的檔、本需求的分支、`.git` 的設定與 hooks，以及 awf 自己的設定、這個 run 的狀態與腳本。副本執行期間正本有任何一項變動就停下、不採用結果。
  - 寫正本的派工（直接在正本與 worktree 上寫檔的 agent）：不核對分支與未提交檔，因為它們本來就會改寫這些內容；跑完後只核對 `.git` 的設定與 hooks，以及 awf 自己的設定、這個 run 的狀態與腳本。沒有成功交件時，另外看 git 是否停在做到一半的狀態（`index.lock`、`MERGE_HEAD`）。
  - 唯讀派工（調研、反駁與 deliver 段審查 diff 的 agent）：沙箱不准寫檔，不逐次核對；你在這段期間另外改的分支或未提交檔不會被發現。
  - 每一段全部跑完時，不分派工方式，再核對一次 `.git` 的設定與 hooks，以及 awf 自己的設定、這個 run 的狀態與腳本。
  - 跑的時候不要在同一個需求上另外動工。寫正本的派工期間，你另外改的分支或未提交檔不會被發現，會和 agent 的改動混在一起。
- 寫檔的 agent 改不了專案根的 `.claude/`、`.codex/`、`.agents/`、`.mcp.json`、`CLAUDE.md`、`AGENTS.md`、知識庫目錄、其他 run，以及這個 run 的狀態、段結果與腳本（epic worktree 裡的同名檔照常可以改）。每次開跑前會用 `codex sandbox` 實際試寫，擋不住就拒絕開跑，不呼叫模型。執行期間 `.claude/teams/`、`.claude/workflows/` 或這個 run 的狀態被改過時一樣停下、列出檔案；先還原（或確認是你自己改的），再跑 `awf`。
- 同一個 run 同時只能有一個 `awf codex run`；上次留下的行程還在、或 git 停在做到一半的狀態（`index.lock`、`MERGE_HEAD`）時不開跑。

### 專案與使用者的 Codex 設定

- 專案（與工作目錄）的 `.codex/config.toml` 只接受允許清單內的鍵：`model`、`model_reasoning_effort`、`model_reasoning_summary`、`model_verbosity`、`project_doc_max_bytes`、`project_doc_fallback_filenames`、`file_opener`、`hide_agent_reasoning`，以及 `[tui]` 底下的單一值。
- 使用者層的 `$CODEX_HOME/hooks.json`（預設在家目錄的 `.codex/`）帶 hook 時預設拒絕開跑。確認那些 hook 可以信任時才加 `--allow-user-hooks`：它們會照樣執行、不受 `awf` 守門，可能看得到或改得了 agent 的動作（能不能改掉工具輸入沒有驗過）。它們也會真的改到專案：實測時一個索引工具的 hook 改了 `.gitignore`、建立自己的目錄，並讓 agent 多跑它的查詢指令。這個放行只能用命令列參數給，摘要與紀錄會記下事件名稱。

## 守門與 --dangerously-bypass-hook-trust

Codex 要你先信任一個 hook 才會執行它；沒信任時 hook 被默默略過，看起來一切正常但什麼都沒擋。`awf` 的守門 hook 是每次執行時臨時帶進去的，所以派工固定帶 `--dangerously-bypass-hook-trust`。

配套做法：

- **每次開跑前實際確認**：用拋棄式的假 repo 叫 Codex 嘗試推送、讀 `.env`、寫守門設定目錄、用 `write_stdin` 送指令，確認都被 hook 擋下、而且放行的改檔照常。任何一項確認不了就拒絕開跑；結果不快取。
- 每次呼叫一律帶 `--ignore-user-config`（不讀你的使用者層 `config.toml`）。
- 風險：這個旗標也讓專案 `.codex` 裡的 hook 不經信任就執行。所以偵測到專案 `.codex` 帶 hook、讀不懂，或 `config.toml` 有允許清單以外的鍵時，直接拒絕開跑。
- 不使用 `--dangerously-bypass-approvals-and-sandbox`，也不使用 `danger-full-access`。唯讀角色用唯讀沙箱，其他角色限定可寫位置、不開網路。
- hook 不是信任邊界。它擋誤操作與明顯的越權；合併、推送、受保護分支要靠伺服器端的 ruleset 與 required check。
- 寫程式的 agent 要能 commit，所以 `.git` 是可寫的。風險是 `.git/config` 與 hooks 會在沙箱外執行。做法是：守門擋下 agent 讀寫 `.git` 的 `config`、`hooks`、`info` 與寫設定的 `git config`；執行器在每次寫正本的派工前後比對這些內容，有變就停下、不採用結果，請人檢查。比對是事後的：改動本身已經發生，停下後要自己清掉。整段結束時，執行器會先終止 agent 留下的所有背景行程，再做最後一次比對。`awf` 自己被強制結束（例如 `kill -9`）時來不及做這件事：下次開跑時 macOS 會查出還活著的並拒絕開跑，Linux 查不到，要自己確認。
- run 目錄與規格目錄在專案裡，agent 的腳本寫得到，也放得了指向專案外的 symlink。執行器寫檔時不跟隨 symlink；開跑前與整段結束時，這兩個目錄（以及 runs_dir 裡直接放的檔）有 symlink 就停下、不寫紀錄，並列出位置。停下時先刪掉列出的 symlink，再跑 `awf`。自己在這些目錄放 symlink 也會被擋。

## 資料外送

用 Codex 跑會把 repo 內容送給 OpenAI。送出的內容有四類：

1. 角色內容（agent 檔）。
2. 派工單。
3. agent 讀到的 repo 片段。
4. 指令輸出（測試、建置、git 等）。

機敏檔由守門擋讀，但擋不住的寫法見〈限制〉；不能送出去的資料不要放在專案裡用 Codex 跑。資料如何被保存與使用，依你的 OpenAI 帳號條款。

量級：

| 段 | 輸入 token | 依據 |
|---|---|---|
| plan | 約 87–105 萬 | 實測同一個需求兩次（第 1 次中途停下） |
| design | 約 97 萬（兩輪） | 實測一次 |
| build | 約 199 萬（2 個子任務，含停下續跑一次） | 實測一次 |
| sync | 約 27 萬 | 實測一次 |
| test | 約 19 萬 | 實測一次 |
| deliver | 約 130 萬 | 實測一次 |

輸入 token 約 8 成是快取。實測用的是很小的需求（新增一個函式），需求越大用得越多；更早的一次 plan 段試跑約 139 萬輸入 token（沒有附紀錄檔）。

每次執行的實際數字在 `summary.json` 的 `input_tokens`、`cached_input_tokens`、`output_tokens`。
