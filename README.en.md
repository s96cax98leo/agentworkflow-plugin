# AgentWorkFlow

[繁體中文](README.md) | **English**

AgentWorkFlow is a Claude Code plugin. Once installed, you describe a requirement in one sentence inside your own project and a team of agents splits the work: research, writing the spec, parallel implementation, verification, review, and drafting the PR description. After each stage it stops and waits for you to read the highlights and approve before moving on. Irreversible actions such as pushing, opening a PR, or merging always wait for your consent at that moment.

Good fit for:
- People who develop with Claude Code and want agents to run "requirement → spec → implementation → verification → PR", while keeping every checkpoint in their own hands.
- Teams who want a fixed way of handling meeting notes, PR reviews, upstream-change analysis, and pre-demo checks.

It only manages the **workflow**. Whether tests come first, commit format, branch naming, and PR size are your call; it asks you about them one by one when you apply it.

This guide has two main parts: [Part 1: Installation](#part-1-installation) (install the plugin, apply it to a project, update) and [Part 2: Usage](#part-2-usage) (how to use every feature). Quick reference, troubleshooting, and reference lists follow at the end.

## Contents

| Part | Covers |
|---|---|
| [Part 1: Installation](#part-1-installation) | Requirements, installing the plugin, verifying, applying to a project, the setup interview, init options, updating and upgrading, uninstalling, Windows and other platforms |
| [Part 2: Usage](#part-2-usage) | Entry points, developing a requirement, requirement types, gates and human decisions, autopilot, pushing and merging, closing and wrap-up, events, progress and cost, interruption and handoff, multi-requirement scheduling, knowledge base and graph, spec layer, deliverables, test exceptions and evidence, test tiers and CI, customizing the flow, adding your own agents, guards, site analysis and debates, other tools |
| [Quick reference](#quick-reference) | "I want to… / type this" table |
| [Troubleshooting](#troubleshooting) | Symptoms and fixes |
| [Further reading](#further-reading) | Detailed docs per topic |
| [Reference: roles, workflows, and commands](#reference-roles-workflows-and-commands) | Full list of agents, workflows, and commands |

---

## Part 1: Installation

### 1. Requirements

- **Claude Code**. The workflow uses plugins and the Workflow tool.
- **Operating system**: the bundled `awf` binary is currently **macOS arm64 (Apple Silicon) only**. Linux, Windows, and Intel Macs are not supported yet; a later release will add them.
- **git**: required.
- **gh** (GitHub CLI): needed to open PRs after pushing, merge, and read CI status; you can skip it if you only go up to deliver.
- **Node.js 18 or later**: needed to dry-run workflow scripts or to run stages with Codex; not used in normal operation.
- **Codex CLI** (optional): only needed to run SDLC stages with Codex; see [`docs/用Codex執行.md`](docs/用Codex執行.md).

No Python and no extra packages are needed.

### 2. Install the plugin

Once per machine. Open Claude Code in any directory and enter:

```
/plugin marketplace add s96cax98leo/agentworkflow-plugin
/plugin install agent-workflow@agentworkflow
/reload-plugins
```

You can also run these in a terminal (same effect; afterwards run `/reload-plugins` in Claude Code or restart it):

```bash
claude plugin marketplace add s96cax98leo/agentworkflow-plugin
claude plugin install agent-workflow@agentworkflow
```

- The repo is public; no GitHub login needed.
- The marketplace name is `agentworkflow`; the plugin name is `agent-workflow`.
- It installs at user scope by default, so it works in every project afterwards.
- The `awf` command-line tool is installed with the plugin and is available directly inside Claude Code (the plugin's `bin/` is on PATH); no separate install.

### 3. Verify the install

In Claude Code, enter `/plugin` and check that `agent-workflow` is enabled; then enter `/agent-workflow:doctor`. It is read-only and offline, and checks the following, each with a fix:

| Check | What it looks at |
|---|---|
| Environment | Whether git, gh, and node exist and are recent enough |
| Versions | Whether the plugin version matches the version the project was applied with (`.claude/teams/VERSION`) |
| Install sources | Whether the same plugin is installed from more than one source |
| Hooks | Whether they run and whether any are registered twice |
| Project settings | Whether `methodology.json` and `guard.config.json` are well-formed |
| Health hints | Model tiers still inherit the main conversation, knowledge base not built, requirement source outside the workspace, recent runs that did not go through `awf next`, etc. (hints only) |

If the project has not been set up yet, it first asks whether you want to apply it.

### 4. Apply it to your project

Once per project. Open Claude Code at the project root and enter:

```
/agent-workflow:init-workflow
```

It first inspects the project (whether there is a lint command, tests, a spec directory, what the main branch is called), then asks you topic by topic. Every question has a default you can accept as-is; what it detects is only a suggestion and is not written unless you choose it. When done it reads the "settings table" (setting | detected | your answer | will be written as) back to you for confirmation before writing. Answers are saved in `.claude/teams/init-answers.json` and used as your previous answers when you change settings later.

**Want defaults first?** Tell it "use defaults for now, I'll adjust later" and it runs `awf init --target . --defaults` instead. To fill in settings later, use `/agent-workflow:settings-missing` (asks only what is not set yet) or `/agent-workflow:settings` (asks everything again).

With defaults, values such as the upstream repo and fork are empty; fill them in before you push or open a PR.

#### What gets added

| Location | Contents |
|---|---|
| `.claude/teams/` | Hard rules `rules.md`, guard config `guard.config.json`, development profile `methodology.json`, schemas, version file `VERSION`, etc. |
| `.claude/settings.json` | Created if missing; if it exists, deep-merged with your values taking precedence |
| `CLAUDE.md` | Created if missing; if it exists, only one line `@.claude/teams/agent-workflow.CLAUDE.md` is appended at the end |
| `_tpm/runs/` | Records of each run (location can be changed during setup) |

#### What is left alone

- Your existing `.claude/agents`, `skills`, and `commands` are not touched.
- An existing `CLAUDE.md` is not overwritten; only one line is appended.
- Guard rules apply only to this plugin's own agents (those prefixed `agent-workflow:`); your existing agents are unaffected.
- Nothing is committed or pushed. Whether to put these files under version control is up to you.

After applying, run `/agent-workflow:doctor` again to confirm there are no errors.

### 5. What the setup interview asks

Each topic below can be changed on its own later: `awf init --target . --reconfigure <topic>` (or use `/agent-workflow:settings`). Restrictive features (read budget, de-identification scan, link enforcement, deliverables, CI, auto-merge) are **all off by default** and only enabled if you explicitly ask.

| Topic | What it confirms | If unanswered |
|---|---|---|
| Development profile (`methodology`) | Which built-in profile to start from (`default` or `lightweight`), whether tests come first | `default` |
| Conventions (`conventions`) | Code-style check command, commit format and check rule, branch prefix, how to catch up with the main branch, PR size limit, document format | From the profile |
| Requirement source (`requirements`) | Where requirements come from: spec files, requirement JSON, a command, or the openspec spec layer | From the profile |
| Constraint documents (`constraints`) | Documents agents must follow; which stages and paths they apply to, whether to trace item by item, any check command | None |
| Model tiers (`models`) | `inherit` (all use the main conversation's model), `auto` (tiered by workload, with floors for review and merge), `fixed` | From the profile |
| Read budget (`read_limits`) | Whether to limit how much agents read (start with `warn`) | Off |
| Parallelism (`parallelism`) | How many subtasks before splitting into sub-plans, maximum sub-plans, whether to pause after each wave | From the profile |
| De-identification (`scrub`) | Whether to scan for client names and other sensitive words, where the rules file lives, when to scan | Off |
| Knowledge base and graph (`knowledge`) | Knowledge-base sources; whether to build the knowledge graph, auto-update it during the flow, cross-repo | From the profile |
| Link ledger (`links`) | Whether to record links between requirements, specs, and tests; whether gaps block automatic approval | Do not block |
| Deliverables (`deliverables`) | Whether to produce documents delivered to the client (details later via `/agent-workflow:deliverables`) | Off |
| CI (`ci`) | Whether to generate the project's test/lint CI file, which commands, which are required | Off |
| Build fix loop (`build_loop`) | Whether fix iterations run only affected tests (the test stage still runs everything) | Off |
| Merge mode (`auto_merge`) | `pr` (open a PR) or `local` (merge locally); whether blocking questions are pre-answered by the recommendation; whether to enable auto-merge | `pr`, no pre-answering, off |
| Main-session rights (`main_session`) | Whether you push the main branch or merge PRs directly from the main session | No |
| Hook registration (`hooks`) | Registered by the plugin, or written into the project's settings.json (recommended on Windows) | plugin |
| Guards (`guard`) | Protected branches, main branch name, acceptance-test directories, docs directories, spec directory, worktree directory | Template defaults |

### 6. init options

The skill usually runs the command for you; if you want to run it yourself, use this table (run at the project root):

| Option | Purpose |
|---|---|
| `awf init --target . --detect [--json]` | Detect and print only; writes nothing |
| `--answers <answers file>` | Apply from an answers file, non-interactive |
| `--defaults` | Use defaults for everything |
| `--hooks plugin\|project` | Hooks registered by the plugin or written into the project (project recommended on Windows) |
| `--reconfigure [<topic>]` | Change settings of an applied project; with a topic, only that one; `--unset` fills in only what was never set |
| `--upgrade [--adopt-new-fields]` | Upgrade the project after updating the plugin; `--adopt-new-fields` adds new profile fields (existing values unchanged) |
| `--force` | Overwrite template files (your `methodology.json`, `guard.config.json`, and "Project rules" are still kept) |
| `--overwrite-user-files` | Replace your settings files wholesale with the template versions too (only when you want a reset) |
| `--with-merge-gate` | Add the merge-gate CI for auto-merge (only after completing the trust-model checklist) |
| `--with-mcp` | Also generate `.mcp.json` |
| `--with-workflows` | Put workflow override files in `.claude/workflows/` (only if you want to edit the templates) |
| `--source <template location>` | Use your own clone of the template (a development version) |

### 7. Update the plugin and upgrade projects

```bash
claude plugin update agent-workflow@agentworkflow
```

After updating, enter `/reload-plugins` in Claude Code. Running only `claude plugin marketplace update agentworkflow` updates the catalog but does **not** update the installed plugin. Before updating, read the "Breaking changes" and "Upgrade steps" in [`CHANGELOG.md`](CHANGELOG.md).

After the plugin is updated, projects already set up are **not** updated automatically. When versions differ, a one-line notice appears at session start. To upgrade:

1. At the project root, run `awf init --target . --upgrade`: template files are replaced with the new version; your `methodology.json` and `guard.config.json` are kept and only new keys are added.
2. The output lists fields the new profile has that yours lacks; after reviewing and agreeing, rerun with `--adopt-new-fields` to add them.
3. Run `/agent-workflow:settings-missing` to answer setting topics new in this version.
4. Run `/agent-workflow:doctor` to confirm.

### 8. Uninstall

- To disable or uninstall the plugin: enter `/plugin` in Claude Code and choose `agent-workflow`.
- Files applied to a project (`.claude/teams/`, the line appended to `CLAUDE.md`, hooks merged into `.claude/settings.json`) must be removed by hand; `_tpm/runs/` holds run records, keep them or not as you like.

### 9. Windows and other platforms

- The plugin does not yet ship binaries for Windows, Linux, or macOS x64, so those platforms cannot be used yet; the notes below apply once they are supported.
- On Windows, choose project-registered hooks when applying (`awf init --target . --hooks project`); init writes the binary's absolute path into `.claude/settings.json`.
- Guards cover both the Bash and PowerShell tools. Background in section 16 of [`docs/踩坑手冊.md`](docs/踩坑手冊.md).

---

## Part 2: Usage

### 1. Entry points

For day-to-day work you only need the entry points below; the main session follows `awf`'s instructions for the details.

| Entry point | Kind | Purpose |
|---|---|---|
| `/sdlc <requirement>` | command | Build a feature, fix a bug, change a requirement (the seven-stage flow) |
| `/event <description>` | command | Meetings, upstream changes, requirement changes, decision rollout, PR review, post-merge watch, etc.; the type is detected automatically |
| `/brief <brief or task ID>` | command | Work from a brief or task sheet: split work, run in parallel, produce documents, route code to SDLC |
| `/demo-check <environment or branch>` | command | Before a demo, test against the script and list what will break and the fallbacks |
| `/agent-workflow:tpm-team` | skill | The entry behind the four commands above; you can also just describe the task in plain language |
| `/agent-workflow:init-workflow` | skill | Apply to a project |
| `/agent-workflow:settings`, `/agent-workflow:settings-missing` | skill | Ask every topic again, or only the unset ones |
| `/agent-workflow:doctor` | skill | Check installation and settings |
| `/agent-workflow:status` | skill | See how far a run has got |
| `/agent-workflow:cost` | skill | See tokens and time spent |
| `/agent-workflow:kb` | skill | Search project documents |
| `/agent-workflow:deliverables` | skill | Set up and audit deliverable documents |
| `/agent-workflow:add-agent` | skill | Add your own agent to the flow |
| `/agent-workflow:correct` | skill | Turn a mistake into a rule that can no longer happen |
| `/agent-workflow:awf` | skill | Ask it when you don't know which `awf` command to run |
| `/agent-workflow:team-debate` | skill | Compare two or three options |
| `/agent-workflow:site-report <URL>` | skill | Analyze a website (technology, infrastructure, business model, performance, competitors) |
| `/agent-workflow:design-system-template` | skill | Template for creating your project's own design-system skill |

Every `awf` subcommand has `--help`; every `awf save-run` subcommand also accepts `--help`, which only prints help and runs nothing.

### 2. Develop a requirement (SDLC)

Take the fictional "Demo Client ACME" as an example: their order system needs an export feature. In the project, enter:

```
/sdlc Add an "Export CSV" button to the order list that exports the currently filtered results, up to 10,000 rows; above that, prompt the user to narrow the range
```

The requirement can also be a file path (for example a requirement file under `plans/`) or an openspec change name.

#### See the plan first

The main session does not start right away. It first lists: the requirement type it inferred (feature, bug, refactor…), which stages it will run, how many agents it expects to dispatch, and which irreversible actions are involved. It only runs after you reply "start". Where the requirement is ambiguous, it asks with options (2–3 options with costs and a recommendation) instead of guessing.

#### The seven stages

Requirements go through plan → design → build → sync → test → deliver → merge in order. Not every requirement runs all of them: bug fixes skip design, docs-only changes skip test. The first stage suggests a type, and you confirm it at the plan gate.

| Stage | What the agents do | What you do at the end |
|---|---|---|
| plan | Research the requirement, existing specs, and relevant code; write `intent.md` (what to solve, scope, acceptance direction); another agent's only job is to find faults | **Gate**: read the intent highlights, issues raised, and open questions; confirm the requirement type |
| design | Write the spec (acceptance criteria) and plan; split into subtasks with file ownership; split into sub-plans planned in parallel if large | **Gate**: review the acceptance criteria, subtasks, and dependencies |
| build | Each subtask gets its own worktree and is implemented in parallel, then merged in order into the integration branch | No gate; stops to ask you if stuck |
| sync | The tool decides how to catch up with the main branch (rebase, merge, or a transit branch) | No gate |
| test | Verify each acceptance criterion at the current commit, check for cheating (editing or skipping tests); add reviews when there is UI or security surface | **Gate**: see pass / fail / unverifiable and decide what to do about failures |
| deliver | Review the whole branch from several angles, with each finding challenged by another agent; draft the PR description | **Gate**: review findings and the PR description; decide whether to push to the fork and open a PR |
| merge | Off by default. With auto-merge enabled, the merge agent checks requirements against evidence and merges only if the tool passes it | Without it, you or your team review and merge the PR on GitHub (see "Pushing and merging") |

Parallelism: when design is large it is split into sub-plans planned by several agents at once and then combined; build implements subtasks without dependencies in separate worktrees at the same time; test verifies sub-plans in parallel shards. Thresholds are in `parallelism` in `methodology.json`. Subtasks can be grouped into "waves"; with `wave_pause` on, it stops after each wave for you to review.

If a stage is rerun and the commit changes (for example a build rerun), completed stages after it are automatically marked stale and their approvals cleared; the flow resumes from the earliest stale stage instead of jumping to a later gate.

#### What each stage leaves behind

All records of a run are under `_tpm/runs/<date>-<event>-<short name>/`: the requirement, each stage's results, approval records, every agent's execution record, and `執行紀錄索引.md`. Agent logs always go under the run directory and are not scattered around the repo. Spec documents (intent, spec, plan, verification report) are written to `specs/<epic>/` in the target repo.

### 3. Requirement types (recipes and modifiers)

The plan stage suggests a requirement type (recipe), which decides the stages to run, research angles, and review aspects; once you confirm it at the plan gate it is locked.

| recipe | For |
|---|---|
| `feature` | New feature (runs every stage) |
| `bugfix` | Bug fix (no design) |
| `change` | Change existing behavior |
| `hotfix` | Urgent fix (can have its own main branch) |
| `refactor` | Refactor with unchanged behavior |
| `deps` | Dependency upgrade |
| `docs` | Docs-only change (no test; non-plan gates can be auto-approved) |
| `test-only` | Tests only (non-plan gates can be auto-approved) |
| `perf` | Performance improvement |
| `spike` | Exploration, feasibility check |
| `revert` | Revert an earlier change |

Modifiers stack on a recipe and can only make it stricter: `ui` (always a design review), `security` (always a security review), `migration` (data migration), `public_api` (external interface), `large` (large change). Requirements with `security`, `migration`, or `public_api` cannot be auto-approved or decided by autopilot.

- **Escalate**: when a requirement turns out bigger than expected, tell the main session; it records it with `awf save-run escalate` (only stricter; size is kept unless you specify one). The tool never downgrades automatically.
- **Back-check**: before pushing, the tool classifies the actually changed files (code, tests, docs, migrations, dependency manifests, agent config) and refuses to push if the changes go beyond the recipe.
- **Customize**: `recipes` and `modifiers` in the profile can be changed or extended (every recipe always has a plan stage).

### 4. Gates and human decisions

At each gate the main session lists the highlights in the conversation:

- Key points of the documents produced (for example the intent's scope, the spec's acceptance criteria).
- What the fault-finding agent refuted.
- **Missing deliveries**: which agent did not deliver. Missing is not the same as "no issues"; it is stated explicitly and you are asked whether to rerun.
- Open questions: the ones that need your decision come first, all asked at once. Before asking, the main session confirms the question still applies at the current commit. Questions you already answered are not asked again (listed as "decided"); answers that the intent or spec did not follow are listed as "decision not applied".
- If a file a review finding points to changed after the review, the finding is marked "location changed, re-verify first".
- Anti-cheat separates "findings" from "checked, no problem": a "checked, no problem" conclusion alone does not count as an anti-cheat finding.
- Early hints when the changed file types do not match the requirement type (computed when design and test are saved).
- The path to the execution-record index: what each agent did and which commands it ran are written in the run directory; open it if you want to dig in.

How to reply:

| You want to | Reply |
|---|---|
| Approve | Reply "approve". The main session records who approved and when with `awf approve --run <run dir> <stage> --by <you>` |
| Answer open questions | Just answer, e.g. "A, hidden columns are not exported". Answers go into the decision memory so later agents won't ask the same question; if answers were all that was missing, the stage is not rerun |
| Request changes | Write what to change. "Adjust" is not approval: the main session handles your comments first and shows you again |
| Plan answers that change the intent | It runs a plan revision round (`awf next --revise`): only rewrites the intent and re-challenges it, without redoing research |
| Send design back | Explain what to change; it runs the design revision round (`sdlc-design-revise`), redoing only affected sub-plans, then returns to the gate |
| Confirm provisional choices agents made from recommendations | Confirm or reject each; nothing can be pushed or merged before you confirm |
| Skip a stuck subtask | Give the reason; once recorded, stages after build cannot be auto-approved and pushing needs an extra confirmation |
| Cancel the requirement | Say "cancel this requirement". It records the cancellation, after which the run cannot be approved or pushed |

- Plan always needs human approval (unless you turned on autopilot for this run, see the next section). Other gates also wait for a person by default; only for low-risk types such as `docs` and `test-only` do non-plan gates first try "policy approval": the tool reads the actual content (failed items, anti-cheat findings, blocking questions, serious findings, refutations, missing deliveries, halts) and passes only if all are clean, otherwise it goes to a person as usual.
- Decisions recorded for this run: `awf save-run decisions <run dir>` (read-only). All decisions are in `_tpm/runs/決策記憶.md`.
- **Pre-answer by recommendation** (off by default): with `decisions.auto_accept: recommended`, low-risk blocking questions are answered by the agent's recommendation and recorded as "unconfirmed" for you to confirm later in one go; not used for the plan stage or for security, migration, and public-API requirements.

**Making sure the approval is really yours**: you can turn on `human_decision_rules` in the guard config. When on, the main session cannot run human-decision commands (approve, answer blocking questions, confirm a merge, escalate the requirement type, cancel, close) under a person's name. You run those yourself, prefixed with `!` in the Claude Code prompt or in your own terminal; the record notes which path the approval came through and it shows in the closing summary. This setting is off by default; when it is off, `/agent-workflow:doctor` mentions it once. Limits and bypasses are in [`SECURITY.md`](SECURITY.md).

### 5. Autopilot

When a requirement is clear and you don't want to review every stage, the main session can approve on your behalf (off by default).

1. Enable `decisions.autopilot` in the profile: `enabled: true`, `authorized_by` (who authorized it), `stages` (which gates may be decided; if omitted = design, test, deliver, merge; plan must be listed explicitly).
2. With `per_run: true`, you decide per run: add `--autopilot` when approving plan (tell the main session "turn on autopilot for this run"). Autopilot is cleared if plan is rewritten.
3. Autopilot uses the same conditions as policy approval, all checked by the tool; it additionally always refuses security, migration, and public-API requirements, custom stages, unconfirmed provisional choices, and stages completed by hand.
4. Deciding plan has extra conditions: the requirement source is a file or openspec (not a single sentence), the intent has a "requirement trace" table whose every row quotes the original requirement verbatim, with nothing missing or extra; the fault-finding agent also checks that the trace matches in meaning.
5. When a person is needed (a halt, a question without an answer), it notifies you and waits.

Pushing, tagging, and `awf publish` always need a person. Autopilot decisions are written to the "Autopilot" section of the closing summary; `awf save-run autopilot-log` lists recent runs' autopilot decisions and how often they were overturned, for periodic spot checks.

### 6. Pushing and merging

After deliver is approved, the main session asks whether to push to the fork and whether to open a PR, **and needs your consent each time** (earlier consent does not carry over). Once you agree it pushes with `awf publish`: before pushing it scans the diff for secrets and confirms every earlier gate is approved and the requirement-type back-check has no gaps. Agents cannot push or approve PRs.

When the branch is behind the main branch, `sdlc-sync` uses `awf sync-branch` to decide how to catch up: leave it if already current, rebase if not pushed, no conflicts, and no merge commits on the branch (with merge commits it merges instead, since a rebase would replay conflicts already resolved), merge the main branch if already pushed, and if there are conflicts open a transit branch from the main branch to resolve them and open a new PR replacing the old one. If the head changes, test always reruns.

There are three merge scenarios:

- **Auto-merge enabled**: the merge agent (`dev-merge-steward`) checks each requirement against verification evidence, and `awf merge-gate` re-checks the head, required checks, test counts, risk, daily limit, and freeze flag; it merges only if the gate passes. On a mismatch it opens a new requirement and sends the PR back. Before enabling, complete the checklist in [`docs/自動合併信任模型.md`](docs/自動合併信任模型.md) and set up a ruleset and required check on GitHub (`awf init --with-merge-gate` adds the CI file). After merging, `event-post-merge` watches the main branch, attributes failures, and proposes reverts and freezes.
- **Not enabled; a person merges the PR on GitHub**: after you merge, the main session reads back the PR state (`awf save-run pr-merged`), confirms it is merged and that the pre-merge head equals the reviewed commit, and writes it to the audit log (labelled separately from auto-merges); only then can the run be closed.
- **No PR; you merge locally** (profile sets `conventions.merge.mode: local`): after you merge, the main session runs `awf next --run <run dir> --confirm-merge --by <you>`, and the tool checks that the merge commit matches what was reviewed. You can also attach a CI log (`--ci-log <path>`); the tool checks it is all green and tested exactly the merge result, and refuses otherwise. If the project merges locally without setting `local`, `/agent-workflow:doctor` will point it out.

### 7. Closing and wrap-up

- **Close**: `awf save-run close`. It requires merge evidence (an audit record of the merged PR or local merge); editing run.json alone cannot close a run. Use `abandon` to cancel.
- **Closing summary**: closing or cancelling writes `<run>/archive/結案摘要.md` (each stage's results, decisions, autopilot decisions, exceptions, links), which the knowledge base can search later.
- **Workspace leftovers**: on close, untracked empty directories, modified tracked files, and processes still running under the run or worktrees are listed for you; nothing is deleted automatically.
- **Knowledge graph**: closing rewrites the knowledge-base vault by default, with a time limit; going over only warns and the close still completes. To skip it, add `--no-kg`.
- **Closeout checklist** (optional): `closeout` in the profile lists what still has to be done after merging (regenerate derived data, documents a person writes by hand); every item must be done before closing. `awf save-run closeout-status` shows the list, `closeout-run` runs items that have a command, and `closeout-done` records hand-written items.
- **Derived-work ledger**: "derived work" reported by agents is merged into `_tpm/runs/derived-ledger.jsonl` on close, without automatic numbering. `awf save-run ledger-list` lists open items, `ledger-set` changes state (run opened, declined, done), and `ledger-dup` marks duplicates.
- **Apply back to specs after merge**: with openspec, after merge the tool shows you the spec changes to apply back and writes them only if you agree.

### 8. Events

Events other than development go through `/event`; the main session detects the type and runs the matching workflow. All have the same shape: "research from several angles in parallel → challenge → write up".

| Event | How to call | Output |
|---|---|---|
| Meeting (meeting) | `/event summarize this transcript <path>` | Meeting summary, decisions, action items, open questions |
| Decision rollout (decision) | `/event roll out this decision: …` | Scope of impact, places to change, requirements routed to SDLC |
| Requirement change (reqs-change) | `/event the requirement changed: …` | Diff, impact, stages to rerun |
| Upstream change (upstream) | `/event upstream main moved / new PR` | Conflict prediction, impact, timeline |
| Pre-demo check (demo-check) | `/demo-check <environment or branch>` | Results of testing against the script, what will break, fallbacks |
| Brief (brief) | `/brief <brief file path or task ID>` | Work split, parallel processing, decision-maker and research versions; code subtasks routed to SDLC |
| PR review (pr-review) | `/event review PR #12` | Suggestions from several lenses (standards, spec, bugs, security, design, history); suggestions only, never approves |
| Post-merge watch (post-merge) | `/event post-merge watch` | CI failure attribution, revert proposal, freeze recommendation |

- Custom event types: add a definition under `events` in the profile (arguments, research angles, before/after steps, outputs); the same name replaces a built-in; brief, pr-review, post-merge, and merge cannot be replaced.
- Conclusions that require code become a handoff turned into a `/sdlc` requirement; derived work is only listed, never numbered by the agents.

### 9. Progress, cost, and records

| You want to see | How |
|---|---|
| How far it has got | `/agent-workflow:status` (`awf watch --once`); `進度.md` in the run directory is a human-readable progress page |
| A persistent progress line in the status bar | Set `statusLine` to `awf statusline` in Claude Code's settings (see [`docs/監控與整合.md`](docs/監控與整合.md)) |
| Notifications (Slack, push, etc.) | Set an external command in the profile's `progress.notify`; only fields such as stage name and status are sent, never requirement content |
| Tokens and time spent | `/agent-workflow:cost`: totals by stage, role, and model, and lists the most expensive agents |
| Decisions recorded for this run | `awf save-run decisions <run dir>` (read-only) |
| Whether run.json was edited by hand | `awf save-run events-check <run dir>`: each run also keeps an append-only event log in which each entry chains the previous entry's hash; it recomputes the state, compares with run.json, and lists hand-edited fields or broken links (read-only) |
| Status for external tools | `awf save-run status --json`, `<run>/progress.jsonl` (with `schema_version`; within a version fields are only added, never changed) |
| Looking things up or summarizing a gate without filling the main conversation | Ask the main session to "send the lookup agent": `awf-lookup` is read-only and can diagnose, summarize gates, report cost, audit deliverables, and check settings |

### 10. Interruption, handoff, and cleanup

| Situation | What to do |
|---|---|
| Usage limit or disconnect stops a workflow | Once recovered, ask the main session to "continue": it runs `awf next --run <run dir>`. In the same session it resumes from the interruption; in a new session the stage reruns (plan reuses completed research) |
| Not sure which runs were interrupted | `awf recover`: lists suspected interrupted runs read-only and predicts whether a rerun resumes or restarts the stage; it never reruns by itself |
| A stage halted | The main session explains the reason and advice; after handling it, run `awf next --run <run dir> --retry` |
| A stage halted but you already fixed it outside the flow | Complete it by hand: `awf save-run complete-halted <run dir> <stage> --by <you> --at <time> --commit <sha> --method <how>`; afterwards every stage other than plan and design needs human approval |
| Switching sessions or handing over to someone | `awf handoff --run <run dir>` writes `接手摘要.md`; the new session reads it first. Start a new session after each run closes; the longer the main session's context, the more each turn costs |
| Worktrees taking disk space | `awf worktree status` takes stock (read-only); to clean up, dry-run `awf worktree prune` first, then add `--write --by <you>` to actually delete |

### 11. Multi-requirement scheduling and merge order

- **Multi-requirement scheduling**: list several requirements (epics) and their dependencies in `_tpm/runs/program.json`; `awf program status` shows each one's state and what blocks it, and `awf program next` lists what can start now with suggested commands (read-only).
- **Dependencies between runs**: start a run with `awf start --after <another run>`; while the run it depends on is not merged, `awf next` returns `waiting` and says what it is waiting for.
- **Merge-queue view**: `awf queue` shows how far in-progress runs are behind the main branch, whether CI evidence is stale, whether re-verification is needed, and whether dependencies allow moving on (read-only, offline, only a hint; merging still goes through merge-gate).
- **Contradictions between requirements**: `awf req-check <requirement ID>…` checks for referenced requirements in different phases, missing acceptance criteria, references to missing or obsolete requirements, and phases that differ from the schedule.

### 12. Knowledge base and knowledge graph

- **Knowledge base** (`/agent-workflow:kb <question>` or `awf kb query`): a full-text index over project documents and past closing summaries; it first finds "which lines of which file", then reads only those lines, saving tokens. `awf kb build` rebuilds the index.
- **Knowledge graph** (build with `awf kg build`): connects specs, documents, the link ledger, and the code index into a graph. `awf kg locate` (find locations), `trace` (trace requirements to code and tests), `impact` (what a change affects), `neighbors`, `check` (broken links), `export` (export as an Obsidian vault).
- **Automatic use in the flow**: when a graph exists, the data packs for plan, design, build, and deliver get an extra section of relevant locations from the graph, so agents read far fewer files; without a graph nothing changes. `knowledge.auto` can update the graph before each stage, inject relevant summaries at session start and on each prompt, and rewrite the vault after closing.
- **Cross-repo**: `knowledge.repos` brings other repos into the graph (read-only for agents).
- **Run only affected tests**: with `build_loop` on, build fix iterations use `awf kg impact` to run only affected tests.
- **Refresh agent**: ask the main session to "send the refresh agent": `awf-refresh` can only rebuild the knowledge-base index, the knowledge graph, and the deliverables index.
- **Tool-first location**: the plan stage first uses `awf locate` to find relevant files in the repo from the requirement's wording; if document hits are sufficient, no locating agent is dispatched.

### 13. Spec layer (openspec) and links

- With the requirement source set to `openspec`, the plan stage checks that the intent matches the proposal's required sections, and design and test check requirement IDs; subtasks can point to spec sections by stable spec IDs.
- `awf spec` reads the spec directory and validates; `apply --write` merges changes back into the current specs (needs your consent).
- `awf spec-lint` checks the completeness of structured acceptance criteria in specs.
- **Link ledger**: each stage save records links between requirements, specs, tests, and commits in `_tpm/runs/links.jsonl`; with `links.enforce` on in the profile, gaps block automatic approval. The closing summary lists the run's links.

### 14. Deliverables

Documents delivered to the client (requirement specs, test reports, operating manuals, change logs, etc.; the catalog has 8 groups and 56 kinds) can be maintained by the flow. Off by default; without a deliverables configuration the flow is completely unchanged.

1. `/agent-workflow:deliverables`: pick which documents to deliver from preset combinations, the repo's actual state, or a contract list; nothing is written to `.claude/teams/deliverables.json` until you confirm.
2. From then on, each requirement's design stage leaves matching sections in the design document, and the deliver stage updates only affected sections and writes `交付摘要.md`.
3. Audit before closing: `awf deliverables status` (complete, stale, missing input, waiting for a person), `check`, `matrix` (requirement traceability matrix), `export`.
4. You can assign a template to each document or to the summary (`template`, `summary_template`); sections follow the template's headings.
5. Privacy rules can only be added, never removed: the traceability matrix keeps only file names as evidence, and approver names are omitted by default.

See [`docs/交付文件.md`](docs/交付文件.md).

### 15. Test-change exceptions and acceptance evidence

- **Tests are off-limits**: agents cannot edit merged tests to make themselves pass. The test stage detects changes to merged tests, and without an exception records them as anti-cheat findings.
- **When a test really must change**: record "which file, which part, and why" in the exception ledger with `awf exception add` (`_tpm/runs/exceptions.jsonl`, only people can record), then ask the main session to rerun test (`awf next --stage test --retry` only recomputes the tool fields, without dispatching agents again). `awf exception list` lists existing exceptions.
- **Evidence bound to a commit**: each acceptance criterion records the commit and tree it was verified on; previous evidence can be reused only if nothing changed outside the paths declared in the profile's `evidence.unaffected_paths`.
- **CI tree check** (optional): with `evidence.ci_tree_check` on, bring CI results in before deliver with `awf next --ci-checks <file>`; if the tree CI tested differs from the tree being delivered, it goes to a person.

### 16. Test tiers and CI

- **What tiers are**: split the project's tests into layers (for example core, extended, release). Each run runs only the important layers; the integration branch and the main line run the full set. Optional: with no setting, all output stays the same as before.
- **How to set up**: the ci topic in `/agent-workflow:init-workflow` asks about tiers. For a project already initialized, `/agent-workflow:settings-missing` fills in just this question, or `awf init --reconfigure ci` asks the ci topic again. Five built-in templates (`single-full`, `fast-pr-full-queue`, `smoke-schedule`, `by-path`, `rollup`) to choose from; replace the commands with the project's actual test commands.
- **Test stage**: the tool works out which layers to run from the changed files and risk paths; skips and reuses are recorded by the tool, and the gate summary lists what ran and what was skipped, with the reason. With `docs_only_rerun` on, a docs-only change reruns only the docs layer.
- **CI files**: `awf ci render` without `--write` only prints the workflow; with tiers, each layer becomes a job plus one aggregate job (default name `ci-gate`). `--write` is done only by a person or the main session. `awf ci check --json` is read-only and reports the three switches.
- **Quarantine** (`switches.quarantine`): only a person can put an unstable test into quarantine, with an owner, an expiry date, and a reason. A quarantine that expires without being released blocks policy approval.
- **Acceptance tests as evidence** (`switches.acceptance_as_evidence`): acceptance tests may be kept out of the merge, archived in the run with a hash binding; `awf ci acceptance list` and `verify` are read-only.
- **Late-layer failures**: when a scheduled or post-merge layer fails, `awf ci attribute` (read-only) bisects to the likely cause and proposes a `git revert` rollback; the tool does not run it.
- **Rollback**: remove the tier settings from the profile's `ci` and run `awf ci render` again to return to the original behavior.
- Details and field tables: [`docs/測試與CI分層.md`](docs/測試與CI分層.md) and [`docs/自訂與擴充.md`](docs/自訂與擴充.md).

### 17. Customizing the flow

Development practices and conventions all live in `.claude/teams/methodology.json` (the profile). Changes take effect from the next stage with no command to rerun. Common settings:

| To adjust | Profile field |
|---|---|
| How each stage works (documents produced, when to test, how to verify) | `stages` (e.g. `stages.build.test_first`, `red_baseline` to capture failing tests before each layer starts) |
| Commits, branches, PR size, document format, how to catch up with the main branch | `conventions` |
| A quick check after editing code, a check before committing | `conventions.quick_check`, `pre_commit_check` |
| A different main branch for some requirement types (e.g. hotfix on main) | `conventions.branch.bases` |
| Local merge | `conventions.merge.mode: local` |
| Model tiers | `models` (`inherit`, `auto`, `fixed`; review and merge have built-in floors that cannot be lowered) |
| Documents agents must follow | `constraints` (stages, paths, item-by-item trace, check command) |
| Requirement types | `recipes`, `modifiers` |
| Parallelism thresholds, waves | `parallelism` |
| Custom stages | `flow`: insert your own stage between the seven (e.g. a compliance review), defined by a script or the step engine, with human or policy approval |
| Custom events | `events` |
| Inherit a built-in profile and change a few items | `extends` |
| Language of dispatch prompts | `prompt_lang` (`zh-TW`, `en`), `prompt_overrides` |
| Read volume and turn limits | `limits` (`mode`, `turns`; by default reads are unlimited and more than 50 turns only triggers a reminder) |
| De-identification scan | `scrub` (then scan with `awf scrub`) |
| The project's test/lint CI | `ci` (`awf ci render` to preview, `--write` to write `.github/workflows/`) |
| What still has to be done after merging | `closeout` |

- **Custom scripts**: design, build, and deliver can use your own workflow scripts (`awf next --script <file>`); `awf script check` does a static check first. Results from custom scripts always need human approval.
- **Template overrides**: `awf init --with-workflows` puts the templates in `.claude/workflows/`; after editing, run `awf build`. Results likewise need human approval.
- **Plan checklists**: `awf checklist check <file>` ticks items based on actually running each item's verification command.

The full field reference is in [`docs/自訂與擴充.md`](docs/自訂與擴充.md).

### 18. Adding your own agents, turning lessons into rules

- **Add your own agent**: `/agent-workflow:add-agent`. You can add your team's own review or research agents to any of plan, design, test, or deliver, dispatched in parallel with the built-in agents; it first registers in the guard config which read-only role's rules apply. build and merge are not open to extensions.
- **Turn a lesson into a rule**: `/agent-workflow:correct`. Starting from a real mistake, it picks the highest feasible enforcement level (tooling, schema, hook, test, docs), proves the old mistake is now blocked, and maintains a "rule ↔ enforcement" table in the "Project rules" section of `rules.md`.
- **Design system**: `/agent-workflow:design-system-template` is a template you copy into your project's own design-system skill; `awf tokens check` scans for hard-coded colors and `awf tokens verify` checks tokens match the source exactly.

### 19. Guards (hooks)

The plugin registers several hooks that check before an agent acts. They apply only to this plugin's agents; your own agents and the main session are unaffected by default.

| Blocked | Details |
|---|---|
| Pushing, merging, approving PRs | Agents cannot push, `gh pr merge`, `--approve`, or write through the GitHub API; only with auto-merge enabled can the merge agent merge after the gate passes |
| Writing upstream, pushing protected branches | Upstream is always read-only |
| Writing outside one's scope | Each role can only write its own area (e.g. implementing agents cannot edit acceptance tests or regression baselines; reviewing agents can only write records) |
| Reading secret files | `.env`, keys, certificates; blocked for the main session too |
| Changing flow data | run.json, approval records, decision memory, exception ledger, CI files, workflow scripts |
| Delivery format | Delivery envelopes are validated when an agent finishes |

- If a hook cannot run (binary not found, timeout) it lets the action through so you are never locked out; for stricter behavior use `--hooks project`.
- If you push the main branch or merge PRs from the main session yourself: `awf init --target . --reconfigure main_session` relaxes the main session's restrictions (upstream repos are always blocked).
- Hooks are only a local speed bump; the real trust boundary is GitHub's ruleset and required checks. See [`SECURITY.md`](SECURITY.md).

### 20. Site analysis and option debates

- **Site analysis**: `/agent-workflow:site-report <URL>` sends 5 analysis agents in parallel (technical architecture, infrastructure, business model, performance, competitors), cross-checks their findings, and synthesizes a full report. You can also do one aspect only: `/agent-workflow:web-recon` (tech stack), `/agent-workflow:infra-forensics` (infrastructure), `/agent-workflow:bizmodel-teardown` (business model), `/agent-workflow:perf-audit` (performance), `/agent-workflow:competitive-intel` (competitors).
- **Option debates**: `/agent-workflow:team-debate`. One agent owns each option and they challenge each other, ending in a comparison table; good for writing ADRs and trade-offs for decision makers.

### 21. Other tools

| Tool | Purpose |
|---|---|
| `awf run-brief --log <file> -- <command>` | Run a command with long output; the full output goes to the log and the terminal shows only the key points |
| `awf render --all --out <dir>` | Generate all workflow scripts to inspect |
| `awf recipe` | See which stages and models a requirement type uses |
| `awf golden` | Run the project's golden set (valid and invalid examples of the delivery format) |
| `awf check-agents`, `check-envelope`, `check-rules` | Check agent files, delivery envelopes, and whether outputs violate rules.md |
| `awf <subcommand> --selftest` | Each tool's self-test |

More usage in `/agent-workflow:awf` and [`plugin/skills/awf/reference/指令.md`](plugin/skills/awf/reference/指令.md).

---

### 22. Running with Codex (optional)

The stages from plan to deliver can be run with the Codex CLI instead: `awf next` → `awf codex run --run <run>` → `awf done` → human approval. Set `models.codex` in the profile first. A stage run with Codex is always approved by a human; events, merge, custom stages, custom scripts, and Windows are not supported. Running with Codex sends repo content to OpenAI. Installation, settings, limits, and guards are described in [`docs/用Codex執行.md`](docs/用Codex執行.md) (Traditional Chinese).

## Quick reference

| I want to | Type |
|---|---|
| Build a feature, fix a bug, change a requirement | `/sdlc <description or path to requirement file>` |
| Work from a task sheet or brief | `/brief <brief file path or task ID>` |
| Summarize a meeting transcript, handle upstream changes, requirement updates, decision rollout, review a PR | `/event <description>` (event type detected automatically) |
| Test against the script before a demo and list what will break | `/demo-check <target environment or branch>` |
| Split tests into tiers, make PRs faster, quarantine flaky tests | `/agent-workflow:init-workflow` (ci topic), or `/agent-workflow:settings-missing` |
| See how far a run has got | `/agent-workflow:status` |
| See tokens and time spent | `/agent-workflow:cost` |
| List decisions recorded for this run | `awf save-run decisions <run dir>` (read-only) |
| See how much disk worktrees use and whether they can be cleaned | `awf worktree status` (read-only); to clean, dry-run `awf worktree prune` first, then add `--write --by <person>` to actually delete |
| The requirement is bigger than expected and its type needs escalating | Tell the main session; it records it with `awf save-run escalate` (only stricter; size is kept unless you specify one) |
| Have agents run our own check before committing | Set a "pre-commit check" command in the profile: agents in build and test fix rounds run it before committing, and if it fails they don't commit and stop to ask you |
| Let the main session decide every gate of this run | Turn on autopilot (see "Autopilot") and say "turn on autopilot for this run" when approving plan |
| A merged test really has to change | Record an exception with `awf exception add`, then rerun test |
| Order several requirements and see what blocks what | `awf program status`, `awf queue` |
| Find where something is written in project docs | `/agent-workflow:kb <question>` |
| See which code and tests a change affects | `awf kg impact` (run `awf kg build` first) |
| Check installation and settings | `/agent-workflow:doctor` |
| Change settings (ask everything again / fill in only unset ones) | `/agent-workflow:settings` / `/agent-workflow:settings-missing` |
| Add your own agent to the flow | `/agent-workflow:add-agent` |
| Turn a mistake you ran into into a rule that cannot be broken | `/agent-workflow:correct` |
| Set up or audit documents to deliver to the client | `/agent-workflow:deliverables` |
| Compare two or three options | `/agent-workflow:team-debate` |
| Analyze a website (technology, infrastructure, business model, performance, competitors) | `/agent-workflow:site-report <URL>` |
| Not sure which `awf` command to run | `/agent-workflow:awf <what you want to do>` |
| Upgrade an applied project after updating the plugin | Update the plugin first, then run `awf init --target . --upgrade` at the project root, then `/agent-workflow:settings-missing` to fill in new settings |

## Troubleshooting

| Symptom | What to do |
|---|---|
| Installed, but `/sdlc` does nothing and agents don't show up | Enter `/reload-plugins` or restart Claude Code; then check with `/plugin` that `agent-workflow` is enabled |
| The plugin doesn't show up in a project | It may have been installed at project scope. Use `claude plugin install agent-workflow@agentworkflow --scope user` instead |
| `Cannot add marketplace "agentworkflow": its source doesn't match…` | This machine previously added a marketplace with the same name from another source (e.g. a local folder). Run `claude plugin marketplace remove agentworkflow` first, then add and install again |
| Updated the plugin but behavior didn't change | Make sure you ran `claude plugin update agent-workflow@agentworkflow` (not marketplace update), then `/reload-plugins`; the project also needs `awf init --target . --upgrade` |
| The main session says the project is not set up | Run `/agent-workflow:init-workflow` |
| A command is blocked by a hook | Usually on purpose: agents cannot push, merge, approve PRs, write upstream, or read `.env` and keys. The message explains why. If it is you pushing the main branch or merging a PR from the main session, you can relax the main session's restrictions with `awf init --target . --reconfigure main_session` (upstream repos are always blocked) |
| Usage limit or disconnect stops a workflow | Once usage is restored, stop that workflow in the main session and ask it to "continue": it runs `awf next --run <run dir>`. In the same session it resumes from where it stopped without rerunning finished agents; in a new session the whole stage reruns (the plan stage reuses completed research). If the stage already halted, fix the cause and run `awf next --run <run dir> --retry`; if after halting you recorded a new decision, or the subtasks to do this time differ from last time, it does not resume but reruns the whole stage under the new decision without replaying old results (the message explains why) |
| A stage halted, but you already fixed it outside the flow and don't want to rerun | Tell the main session you want to complete it by hand; with your consent it runs `awf save-run complete-halted <run dir> <stage> --by <you> --at <time> --commit <sha> --method <how it was done>`. The original halted result is kept as a record and the stage becomes done; afterwards every stage other than plan and design needs human approval and cannot be auto-approved or decided by autopilot |
| The main session says it can't find the workflow's result | The error lists the most recently scheduled stage and script. Save the Workflow output to a file and use `awf done --run <run dir> --output <file>`; Workflow's original output format (outer `summary`, `result`) can be given directly. A result saved this way counts as manually provided and needs human approval |
| A person merged the PR on GitHub but the run can't be closed | Have the main session run the human-merged-PR confirmation (`awf save-run pr-merged`): it reads back that the PR is merged and that the pre-merge head equals the reviewed commit, writes the audit record, and the run can then be closed |
| Closing is refused because closeout items are not done | Use `awf save-run closeout-status <run dir>` to see what is missing, then complete it with `closeout-run` or `closeout-done` |
| The test stage says a merged test was changed | If the change is necessary, record an exception with `awf exception add` and rerun test; if not, have the agent fix the code, not the test |
| Automatic approval or autopilot is refused | The message lists the reasons (failed items, anti-cheat findings, decision not applied, completed by hand, non-standard result, etc.); a person reviews and approves as usual |
| Switching sessions or handing over to someone else | Run `awf handoff --run <run dir>` to write `接手摘要.md`; the new session reads it first and then continues |
| You suspect a workflow stopped midway (usage limit, disconnect) | Run `awf recover` to list suspected interrupted runs read-only and predict whether a rerun resumes or restarts the stage; it never reruns by itself, a person decides |
| Not sure what is misconfigured | `/agent-workflow:doctor`, then follow each item's fix |

## Further reading

| Want to know | See |
|---|---|
| Overview before evaluating or adopting: what it can do, how it gates, its limits | [`docs/產品說明書.md`](docs/產品說明書.md) |
| The whole way of working: roles, gates, dispatch, envelopes | [`docs/開發模式總覽.md`](docs/開發模式總覽.md) |
| Details of each SDLC stage | [`docs/ai-native-sdlc.md`](docs/ai-native-sdlc.md) |
| A complete walkthrough (including a decision needed mid-build, one unverifiable item in test, pushing to the fork without a PR) | [`docs/套用範例.md`](docs/套用範例.md) |
| System design approach | [`docs/系統設計方法.md`](docs/系統設計方法.md) |
| Event handling (meetings, upstream, PR review, etc.) | [`docs/事件處理.md`](docs/事件處理.md) |
| Development profiles, requirement-type routing (recipes), custom stages, adding your own agents, placeholders, init options, upgrades | [`docs/自訂與擴充.md`](docs/自訂與擴充.md) |
| Dispatch prompt and delivery envelope format | [`docs/agent-協作規則.md`](docs/agent-協作規則.md) |
| Auto-merge: lines of defense, pre-enable checklist | [`docs/自動合併信任模型.md`](docs/自動合併信任模型.md), [`docs/adr-agent-auto-merge.md`](docs/adr-agent-auto-merge.md) |
| Deliverables | [`docs/交付文件.md`](docs/交付文件.md) |
| Test tiers, CI templates, quarantine, late-layer attribution | [`docs/測試與CI分層.md`](docs/測試與CI分層.md) |
| Progress, cost, notifications, multi-requirement scheduling, merge-queue view (`awf queue`) | [`docs/監控與整合.md`](docs/監控與整合.md) |
| Knowledge graph and spec layer | [`docs/知識圖.md`](docs/知識圖.md), [`docs/規格層.md`](docs/規格層.md) |
| Upgrading from 0.x to 1.0 | [`docs/升級到1.0.md`](docs/升級到1.0.md) |
| Lessons learned in practice | [`docs/踩坑手冊.md`](docs/踩坑手冊.md) |
| External plugins we referenced | [`docs/參考-pstack.md`](docs/參考-pstack.md) |
| Changes per version | [`CHANGELOG.md`](CHANGELOG.md) |
| Security policy and vulnerability reporting | [`SECURITY.md`](SECURITY.md) |

A few design points: gates are decided by `awf`, a tool with no LLM in it, from actual data, never by trusting an agent that says "it passed"; agents that write don't verify and agents that verify don't edit; hooks are only a local speed bump, and the real trust boundary is GitHub's ruleset and required checks.

## Reference: roles, workflows, and commands

**Roles** (14 core roles, 6 site-analysis agents, 2 data helpers):

| Group | Role | Responsibility |
|---|---|---|
| SDLC | `dev-spec-author` | Writes the intent, spec, and plan; splits subtasks and file ownership |
| | `dev-acceptance-tester` | Writes tests from the acceptance criteria; only writes tests |
| | `dev-implementer` | Implements one subtask in its own worktree |
| | `dev-integrator` | Merges subtask branches into the integration branch and keeps up with the main branch |
| | `dev-verifier` | Verifies each item and checks for cheating; reports only |
| | `dev-design-reviewer` | When there are UI changes, tests design and accessibility in a browser; reviews only, never edits |
| | `dev-security-reviewer` | When there is security surface, does a security review; reviews only, never edits |
| | `dev-merge-steward` | Checks requirements against evidence and merges only if the gate passes; never approves PRs |
| | `dev-release-watcher` | Watches after merge, attributes failures, proposes reverts and freezes |
| Events | `tpm-planner` | Splits an event into subtasks and a dependency graph; decides the requirement type in the plan stage |
| | `tpm-researcher` | Researches one question with sources cited; also has an upstream-analysis mode |
| | `tpm-reviewer` | Reviews a PR or branch, suggestions only; reviews the whole branch in the deliver stage |
| | `tpm-skeptic` | Dedicated to refuting others' findings; when unsure, the refutation stands |
| | `tpm-writer` | Writes finalized material into documents |
| Site analysis | `tech-architect`, `infra-analyst`, `biz-analyst`, `perf-auditor`, `competitor-scout`, `lead-synthesizer` | Technical architecture, infrastructure, business model, performance, competitors, then a synthesized report |
| Data helpers | `awf-lookup`, `awf-refresh` | Lookup agent (read-only; summarizes run status, gate highlights, cost) and refresh agent (rebuilds the knowledge-base index and knowledge graph) |

There are also 2 legacy thin shims, kept for one version and removed in the next: the old `dev-pr-reviewer` has been merged into `tpm-reviewer`, and the old `tpm-upstream-analyst` into `tpm-researcher`.

**Workflows** (13 workflows, generated stage by stage by `awf next` and run by the main session):

- SDLC: `sdlc-plan`, `sdlc-design`, `sdlc-design-revise`, `sdlc-build`, `sdlc-sync`, `sdlc-test`, `sdlc-deliver`, `sdlc-merge`
- Events: `event` (shared by meetings, decision rollout, pre-demo checks, requirement changes, upstream changes), `event-brief`, `event-pr-review`, `event-post-merge`
- Custom stages: `flow-steps`. Built-in templates have also started moving to the same step engine; one pilot is done, with dispatch content identical to before.

**Commands** (4 commands): `/sdlc`, `/event`, `/brief`, `/demo-check`. Everything else is a skill, invoked as `/agent-workflow:<name>`.

## License

The plugin's text files (agents, skills, commands, workflow templates, scaffold, docs) are MIT, see [`LICENSE`](LICENSE). The `awf` binary (`plugin/bin/`) is free to use but may not be redistributed, modified, or reverse engineered, see [`LICENSE-BINARY`](LICENSE-BINARY); its source code is not public.
