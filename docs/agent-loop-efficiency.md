# Agent-loop efficiency: where DSH's requests come from, and what other harnesses do

Status: analysis + validation plan. Nothing in the loop has been changed.

## The concern

DSH alternates model response, tool call, tool result, and the next model call. So every tool call
costs a model request that re-sends the whole (cached) context. Cached input is still billed. On the
gateway bill, DSH made 1,092 requests in half a day ($81). ZCode made 2,567 requests in a week ($359).

Two things follow from those numbers directly:

- per request, DSH is *cheaper* than ZCode ($0.074 vs $0.14);
- per unit of work, DSH makes far more requests.

So the lever is request count (and the context each request re-sends), not price per request.

## What the logs say (this conversation, 21 turns)

Measured from the session log with `scripts/analyze-session.mjs`:

| Metric | Value |
|---|---|
| Model requests (steps) | 506 |
| Tool calls | 565, that is **1.16 calls per request** |
| Steps issuing more than one call | 76 (15%), max 4 |
| Cache hit ratio (cached / (cached + uncached)) | **97.4%** |
| Mean context per request | ~380K cached + ~10K uncached tokens |
| Output | ~0.8K tokens per request (small) |
| Requests per turn | median 15, max 86 |
| Bash calls that already chain commands with `&&`/`;` | **98%** |
| Steps that narrate text before the call | 72% |

Conclusions:

1. **Caching works.** The cost is volume: hundreds of requests × a very large context.
2. **The loop already supports batching.** Multiple calls per step are accepted, executed through a
   bounded pool (`maxParallelToolCalls` default 10), and all results return in the next request. The
   model just rarely emits more than one call (1.16 per step).
3. **Nothing tells the model to batch.** Neither the system prompt nor any shipped tool description
   mentions running independent calls together. Claude Code and Codex both instruct it explicitly.
4. **Read-only tools already run in parallel.** 23 `isConcurrencySafe` declarations cover 24 shipped
   tool names (`read`, `read_image`, `glob`, `grep`, `web_fetch`, `web_search`, the MCP/list/trace
   tools); the scheduler is fail-closed, so everything else (bash, edits, writes) is an exclusive
   barrier. (Corrected: an earlier draft of this note grepped only each package's index.ts.)
5. **Context is allowed to balloon.** Compaction triggers at `min(W × 0.8, W − output − 65K)`: for the
   1M-context model that is ~800K tokens. The tool-result pruner only trims results over 8192 chars,
   and only once compaction pressure qualifies. Hence ~380K cached tokens per request.

### How much is batchable here?

- Strictly read-only consecutive runs: 34 runs, the longest 3, about 8 requests (1.6%).
- Consecutive edit-only steps on different files: 53, about 10.5%.
- Ceiling for *this* session with perfect batching: **~12% fewer requests**.

This was an implementation session with dependent steps (edit, run, inspect, fix). The model already
packed commands into compound shell calls. The savings depend on the workload.

## What other harnesses do

| Harness | Parallel tool calls | Context control | Notes |
|---|---|---|---|
| **Claude Code / Anthropic API** | Multiple `tool_use` blocks per turn by default; the harness runs them and returns every `tool_result` together in the next user message ([docs](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/parallel-tool-use)). The Claude Code prompt instructs batching independent calls. | Prompt caching with explicit breakpoints; **tool result clearing** (`clear_tool_uses_20250919`) automatically replaces the oldest tool results with placeholders once context passes a threshold ([docs](https://docs.anthropic.com/en/docs/build-with-claude/context-editing)); auto-compaction. | Read-only tools run concurrently; side-effecting tools sequentially. |
| **Codex CLI** | Responses API with `parallel_tool_calls: true`. When enabled, codex-cli adds an explicit batching instruction ([Codex prompting guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide)). Scheduling is a readers/writer lock: reads share, writes exclude ([Agent Harness Atlas](https://biosdiscovery.ai/agent-harness-atlas)). `apply_patch` edits many files in one call. | Auto-compact then continue. | **Measured**: with an explicit batching instruction, 52–55% fewer model cycles and 27–45% lower weighted usage on read-heavy investigations; cached input fell 56–65%. An overly aggressive variant *cost 26.8% more*. Models serialize without concrete guidance: ~1,600 batchable calls, ~100 actually batched ([openai/codex#35050](https://github.com/openai/codex/issues/35050)). |
| **pi** (earendil-works/pi, formerly badlogic/pi-mono) | `Promise.all` unless a tool declares sequential execution ([Agent Harness Atlas](https://biosdiscovery.ai/agent-harness-atlas), [pi-agent-core](https://deepwiki.com/badlogic/pi-mono/3-pi-agent-core:-agent-framework)). | Compact then continue; forked agents reuse the parent's prompt cache when tool descriptions match. | DSH's `isConcurrencySafe` and steering/follow-up inbox mirror pi's design. |
| **OpenCode** | AI SDK concurrency: parallel groups with an exclusive barrier. | Compact then continue. | 9-strategy fuzzy edit; server-first. |
| **Oh My Pi** | Shared/exclusive scheduler; persistent embedded shell with ~58 in-process utilities. | Compact then continue. | Persistent shell state reduces setup commands per call. |
| **ZCode** (Z.ai's GLM harness) | Not publicly documented. Public reviews describe a loop: task, plan, edit or run or browse, verify, review. It is built around GLM-5.3. That model was post-trained on long multi-day engineering tasks in runnable environments to "push through long tasks" ([review](https://flaviocopes.com/zcode/), [Z.ai](https://z.ai/blog/glm-5.2)). | 1M context; reasoning always on. | Its low request count per unit of work is most plausibly a property of the model + harness being co-tuned, not a documented batching mechanism. |
| **DeepSeek Harness** | Bounded pool, cap 10, results kept in model order; no shipped tool is concurrency-safe; no batching guidance. | Compaction at 80% of the window; prunes only oversized results under pressure. | This analysis. |

## Is "ask the model to batch, send only when all are done" feasible?

Yes, and it is the standard pattern. Every piece exists in DSH except the policy:

- Model/API: GLM-5.x over the `anthropic-messages` route accepts multiple `tool_use` blocks per turn.
- Harness: multi-call steps, batched results and a bounded pool are present.
- Missing: an instruction to batch, tools that declare concurrency safety, and multi-file patches.

Two caveats from the Codex data:

- Gains are large for read-heavy investigations and small for mutation-heavy work (this session: ~12% ceiling).
- Wording matters: an aggressive instruction expanded investigation scope and cost more.

## The bigger lever may be context size

Requests × context is the cost. At ~380K cached tokens per request, halving the context saves as much
as halving the request count, and it applies to *every* workload. Two settings to evaluate:

1. `compaction-basic` `thresholdRatio` from 0.8 to about 0.35 for 1M-window models. That compacts at about 350K tokens instead of about 800K.
2. Clearing or pruning old tool results before the compaction threshold, in the spirit of Anthropic's
   tool result clearing (keep the newest N results verbatim, replace older ones with a marker), with
   care for cache invalidation.

Each compaction is itself one model request and a cache miss, so the threshold should not be too low.

## A/B result (one run each, same task, same model, same workspace)

Read-only investigation of DSH's tool scheduling, five questions, report to a file. Treatment adds
the batching instruction to `/root/.dsh/apps/AGENTS.md`.

| | Control | Treatment | Δ |
|---|---|---|---|
| Requests | 24 | 21 | −12.5% |
| Tool calls per step | 2.00 | 2.70 | +35% |
| Steps that batched | 39% | 75% | n/a |
| Input tokens (cached + uncached) | 748K | 653K | −12.7% |
| Tool calls made | 46 | 54 | +17% |
| Report coverage | 5/5, 23 concurrency-safe tools found | 5/5, same 23 found | parity |

The instruction changes behaviour and the bill follows; the gain is smaller than the Codex benchmark
because the model already batched 39% of steps on this read-heavy task. n = 1 per arm: treat the
magnitude as indicative, the direction as solid.

## Validation plan (measure before implementing)

Use the Codex methodology on a task where batching should matter:

1. Pick a **read-heavy** repository investigation (many independent searches and reads). Also pick a
   **mutation-heavy** task. Freeze repo state, model, effort and permissions.
2. Run each task twice: control, and with a batching instruction added to `AGENTS.md` (or a system
   prompt section). Candidate wording, adapted from the Codex report:

   > Issue every independent tool call in the same response. Keep dependent calls, waits, approvals,
   > conflicting edits, and adaptive investigations where a result changes the next step sequential.
   > Do not expand scope because more calls can be launched.

3. Compare with `scripts/analyze-session.mjs`: requests, calls per step, cached/uncached tokens,
   weighted cost, task coverage.
4. Then, separately, A/B the compaction threshold (0.8 vs 0.35) on a long task and compare cached
   tokens per request.

Decision rule: adopt the batching instruction if the read-heavy task shows ≥20% fewer requests with
equal coverage; adopt the compaction change if cached tokens per request fall ≥30% without more
overflow retries or visible quality loss.

## Follow-ups if validated

- Add the batching guidance to the system prompt / tool descriptions (a small plugin or a profile patch).
- Declare `isConcurrencySafe: true` on read-only tools (`read`, `glob`, `grep`, `read_image`) for latency.
- Evaluate enabling `applyPatch` so multi-file edits take one call.
- Add "calls per step" and "cached tokens per request" to the usage report so this stays visible.

## Sources

- Anthropic, Parallel tool use: https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/parallel-tool-use
- Anthropic, Context editing (tool result clearing): https://docs.anthropic.com/en/docs/build-with-claude/context-editing
- OpenAI, Codex prompting guide: https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide
- openai/codex issue #35050 (controlled batching benchmark): https://github.com/openai/codex/issues/35050
- BIOS, Agent Harness Atlas (8 harnesses from source, incl. DSH): https://biosdiscovery.ai/agent-harness-atlas
- pi-agent-core (tool execution): https://deepwiki.com/badlogic/pi-mono/3-pi-agent-core:-agent-framework
- ZCode review (GLM-5.3): https://flaviocopes.com/zcode/ ; Z.ai GLM-5.2: https://z.ai/blog/glm-5.2
- DSH internals: `dsh-tools` pipeline (`executionMode`, fail-closed), `dsh-agent-loop` tool-calls
  (`maxParallelToolCalls` 10), `dsh-compaction-basic` (thresholdRatio 0.8), `dsh-compaction-tool-result-pruner`.
