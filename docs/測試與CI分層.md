# 測試與 CI 分層

這份文件說明怎麼把專案的測試分成幾層：每個 run 只跑重要的層，合併前、合併後再跑全量。分層是選填功能，沒設定時所有輸出與原本逐字相同。

先講結論：

- 跑哪些層、每層跑什麼指令、哪些必過，都由你在 profile 的 `ci` 決定；工具只讀設定，不替你挑。
- 沒設定分層時，`awf ci render`、狀態機、存檔指令的輸出都不變。
- 判不出要跑哪些層時，一律跑全部；風險升級只加層、不減層。
- 隨時可以拿掉設定退回原狀（見〈退回方法〉）。

## 分層設定

分層寫在 profile 的 `ci` 底下，和 `ci.jobs` 擇一（同時寫會報設定錯誤）。欄位表見 `docs/自訂與擴充.md`〈測試與 CI 分層設定〉。重點：

- `tiers[]`：一項一層，每層也是 CI 的一個 job。`run` 是這層的指令，`when` 說明什麼時候跑（`pr`、`merge_queue`、`post_merge`、`schedule`、`release`、`manual`），`paths` 選填，改動檔命中才跑。
- `role`：`important`（重要層，沒標層級的測試算這層）、`unit`（build 段的單元測試指令）、`docs`（只改文件時重跑的層）；每個 role 至多一層。
- 延後層：`when` 不含 `pr` 也不含 `merge_queue` 的層。必須寫 `owner`（負責人）與 `notify`（失敗時怎麼通知），缺任一項會被擋。
- `tier_rules`：依改動路徑或 modifier 升級，只能加層。
- `marker`：測試層級的標記方式，支援 `pytest`、`jest`、`nextest`、`list` 四類；工具只存取你的選擇式，不解讀。
- `switches`：三個開關，預設全部 `false`：`quarantine`（隔離區）、`acceptance_as_evidence`（驗收測試只當證據）、`docs_only_rerun`（只改文件時只重跑文件層）。

## 五個內建範本

範本是現成的 `ci` 片段，指令是要你改掉的佔位，套用後換成專案實際的測試指令。已有 `ci.jobs` 或 `ci.tiers` 的設定不會被範本覆蓋。

| 範本 id | 做法 |
|---|---|
| `single-full` | 單層全跑，PR 時全部跑、必過；和沒分層時一樣 |
| `fast-pr-full-queue` | PR 只跑 fast（重要層）；進合併佇列時 fast 與 full 都跑。要在 GitHub 開啟 merge queue |
| `smoke-schedule` | PR 只跑 smoke；full 每天排程跑，失敗通知負責人（延後層） |
| `by-path` | core 每次 PR 都跑；extended 只在改到列出的路徑時跑；full 在合併佇列跑 |
| `rollup` | 小需求合在一起跑：進整合分支的 PR 只跑重要層；整合分支開 PR 進主線、或推到整合分支時跑全部層 |

`rollup` 的做法是：多個需求先合進同一條整合分支，在整合分支上一次跑全量、一個 PR；各 run 自己只跑重要的層。整合分支名用 `ci.integration_branch`（預設 `integration`）。

## 設定入口

- `awf init`：偵測到測試框架時，ci 主題會附上偵測結果與建議的範本；訪談的分層題最後一項是「自己定義」。
- `awf init --upgrade`：已啟用 ci 但還沒有分層的專案，結尾會提示可以設定分層。
- `awf init --detect --unset --json`、`/agent-workflow:settings-missing`：列出還沒設定的 `ci_tiers` 主題，只補這一題。
- `awf init --reconfigure ci`：單獨重問 ci 主題，並寫入你選的範本。
- `awf doctor`：ci 已啟用而沒有分層時多一項 info 提示與修法；沒啟用 ci 或已設定時不列。

## render 與彙總 job

`awf ci render` 依設定產生 GitHub Actions workflow（不帶 `--write` 只乾跑、印出內容；`--write` 才寫檔，只由人或主 session 做）。有分層時：

- 每一層一個 job；有 `paths` 的層由一個 changes job 判斷，沒命中就略過。
- 另有一個彙總 job（名稱預設 `ci-gate`，用 `ci.aggregate_name` 改）。略過的層算通過，任一必過層失敗或取消、或 changes job 失敗，彙總 job 就失敗。
- 彙總 job 帶 `if: always()`；workflow 的權限只有讀取；第三方 action 只用釘 SHA 的 checkout。
- 必過檢查的名單：彙總 job 加上沒有 `paths`、`when` 含 `pr` 或 `merge_queue`、`required: true` 的層。有 `paths` 的層與延後層由彙總 job 涵蓋，不另列。`--write` 沿用只加不刪。
- `fast-pr-full-queue` 的 workflow 在合併佇列觸發時跑全部層；`rollup` 依 PR 目標分支決定跑重要層或全部層。

`awf ci check` 核對設定與已產生檔的漂移；加 `--json` 輸出一個物件，其中 `switches` 帶三個開關的布林值，沒設定分層時三欄都是 `false`。設定有錯 exit 2，其餘 exit 0；漂移寫在 `drift` 欄位，不影響 exit code。

## test 段怎麼用分層

- 算層是確定性的：輸入只有 diff、設定、recipe 與 modifier，不看失敗率、耗時或歷史次數。相同輸入得到逐字相同的結果。
- 沒標層級、標記讀不懂、層名不在設定裡的測試，算重要層。
- 命中重要層規則、recipe 帶 security／migration／public_api、或 bugfix 新增的測試檔，一律算重要層。
- diff 讀不出、或有改動檔對不到任何層的路徑規則時，選出全部可跑的層。
- 改到狀態機、存檔、守門、合併閘門這類風險路徑時，選出全部層。
- 沿用：層設定與層 paths 底下的 git 物件雜湊都和上一輪相同、上輪該層通過且沒有非標準標記時，沿用上輪結果；改任一輸入就不沿用。
- 略過與沿用的紀錄由工具寫，agent 在信封自填的不算。閘門摘要列出跑了哪些層、略過哪些（含理由）、沿用哪些與省下的秒數（只供參考，缺資料顯示「未知」）；`awf cost` 也多一節〈分層〉。
- build 段：資料包列出單元測試指令；implementer 在 commit 前要全過，整合後再跑一次，沒過就 halted。
- deliver 段：測試被降層（原本是重要層、現在標成別層）時逐支列出，reviewer 要核對；拿不準的放回重要層，政策核准會拒絕，要人看過。
- 只改文件：`docs_only_rerun` 開啟，且 test 之後的改動檔全在白名單（`docs/` 底下的 `.md`、根目錄的 `README*.md`、根目錄的 `CHANGELOG.md`）時，只重跑 `docs` 層。agent 檔、skill 這類會改變行為的 `.md` 不算文件；判不出一律當不是。

## 隔離區

不穩定的測試可以暫時放進隔離區。要先把 `ci.switches.quarantine` 設成 `true`。

- 隔離只能由人記：`awf quarantine add --test <完整測試名> --owner <負責人> --expires <YYYY-MM-DD> --reason <理由> --by <人> [--tier <層>]`。五項都要給，到期日要是今天之後；`--by` 不能是 policy 或 autopilot，也不能給多個；開關沒開時一律拒絕。
- `awf quarantine release --id <q行號> --reason <理由> --by <人>` 解除；`awf quarantine list [--json]` 唯讀列出。
- 帳本是 runs 目錄底下只附加的 `quarantine.jsonl`，team agent 寫不到。
- 隔離中的測試照跑、照記。某條失敗的條目，只有每支 `FAILED:` 的測試都在有效隔離區時，才標 `quarantined`、不擋；有一支不在就照擋。
- 過期而沒有解除的隔離，會讓 `--by policy` 與 `--by autopilot` 核准被拒絕（原因含「隔離區過期」）；人工核准只警告。

## 驗收測試只當證據

預設驗收測試要合進整合分支。`ci.switches.acceptance_as_evidence` 開啟後，驗收測試可以只當證據、不合併，但要符合：

- 測試檔封存在該 run 的 `test/acceptance/`，附 manifest（head、每檔路徑與 sha256）；封存內容、manifest 被改或多放檔案，核對都會失敗。
- 封存檔不能仍在 head 的樹裡，manifest 的 head 要等於目前 head。
- recipe 是 bugfix 時，重現測試不合併必須由人決定：`awf ci acceptance add --run <名> --file <path> --by <人> --reason <理由>`；決定綁封存檔當下的 sha256，封存被改動後決定失效。
- `awf ci acceptance list`、`awf ci acceptance verify --run <名>` 唯讀；帳本 `acceptance-evidence.jsonl` team agent 寫不到。
- agent 自填的「不合併」「已封存」欄位不算，只看 manifest 與帳本；有問題時政策核准與自動駕駛拒絕。
- 宣稱由 verifier 填：在驗收條件的信封 payload（`criteria` 的頂層）寫 `not_merge`，列出宣稱不該進整合分支的測試檔（相對路徑，不可為絕對路徑或含 `..`）。工具在存 test 段時封存這些檔、把結果寫成工具欄位；直接存檔或信封自填的同名欄位會被拿掉。
- 開關開著時，驗證者的派工單才會附上這段說明（含 `not_merge` 的填法）；開關關著時派工單不帶這段，寫了 `not_merge` 也不會生效。

## 延後層失敗的歸因與回退

延後層（排程、合併後、release 等）失敗時，用 `awf ci attribute <結果檔> --layer <層> [--profile <檔>] [--json]` 找出可能的元凶。這個指令只讀、不跑 git、不連網。

- 結果檔一行一筆，記每次合併的 `seq`、`merge_sha`、層與結果（pass、fail、unknown）。
- 二分找第一個 fail：前一筆 pass、這筆 fail 時判定元凶，並提出回退方案 `git revert -m 1 <sha>`（只是方案，工具不執行）。
- 只有一筆、前一筆是 unknown、結果不單調時，只列候選範圍（最多 20 筆），不給回退方案；壞輸入判無法驗證。
- 通知內容的收件人與方式逐字取自該層設定的 `owner` 與 `notify`；實際送出由人或主 session 做。
- 同樣輸入得到逐字相同的輸出；輸出不含時間與連結。

## 退回方法

分層設定全部是選填。要退回原狀：

1. 從 profile 的 `ci` 拿掉 `tiers`、`tier_rules`、`marker`、`switches`、`integration_branch`、`aggregate_name`、`template`。要改回一般 job 就改寫 `ci.jobs`。
2. 重新執行 `awf ci render`（要寫檔才加 `--write`）。
3. 之後 `awf init --reconfigure`、`awf ci render`、`awf doctor` 與流程各段的輸出，和從未設定時逐字相同。

已存在的隔離區帳本與驗收證據帳本是歷史紀錄，拿掉設定後不再被讀取，不需要刪除。

## 升級步驟

已 init 的專案：升級 plugin 後跑 `awf init --upgrade` 看提示，再用 `awf init --reconfigure ci` 選範本，最後 `awf ci render` 乾跑確認內容，由人決定要不要 `--write`。
