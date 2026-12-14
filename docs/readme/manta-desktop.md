# Manta personal desktop

Manta is the opt-in identity for the personal development checkout. The macOS launcher sets `ORCA_PERSONAL_BRAND=manta` in its own process, with an isolated home, CLI configuration, temporary directory and Electron profile. The branding flag alone does not isolate a profile. Keep these paths separate from the installed client.

The launcher uses the development build from this checkout. It keeps the pre-ready development Keychain service and applies the Manta display name after Electron is ready. The default icon comes from [manta.png](../../resources/manta.png). Custom icons still take precedence. Packaged apps and unbranded checkouts retain their usual identity. Upstream services, accounts, protocol names and commands keep the Orca name.

## Reading cache usage

The context ring keeps its usual window percentage. A nearby label shows the share of input tokens read from cache on the latest measured request. Hover or click the ring for exact counts. On narrow layouts the label folds away before the model name. The details remain available through the ring or the toolbar overflow menu.

| Source           | Cache reads               | Total input                                             |
| ---------------- | ------------------------- | ------------------------------------------------------- |
| Codex app-server | `last.cachedInputTokens`  | `last.inputTokens`, which already includes cached input |
| Claude           | `cache_read_input_tokens` | Uncached input plus cache creation plus cache reads     |
| Pi RPC           | `cacheRead`               | Input plus cache writes plus cache reads                |

Output and reasoning tokens do not enter the fraction. A measured zero displays as 0%. Missing or inconsistent counts and context-only estimates have no cache label. A result needs a usable context reading to appear in the composer. A context refresh after an assistant response preserves the matching breakdown. The composer does not infer per-request measurements from session totals or CLI text.

To compare Codex models over time, open **Settings → Stats & usage → Usage Analytics → Codex**. The cached input card and model breakdown use the total recorded cached input divided by total input in the selected range and scope. Historical logs may use zero for missing cache fields, so an aggregate with no recorded reads omits the percentage. The existing tracking opt-in and filters are unchanged. These percentages measure tokens, not the number of requests or cost savings.

## Team collaboration proposal

The [interactive workbench](./manta/workbench.html) lets you search sample conversations, review a change and export feedback. The [architecture diagram](./manta/architecture.html) shows how sharing, revocation and human approval affect each participant. Each HTML file runs offline on its own. The workbench needs JavaScript for interaction. See the [previews and download instructions](./manta/README.md).
