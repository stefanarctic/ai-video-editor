# Palmier Pro — Research Notes

*Research compiled: Jul 3, 2026 · Source: [palmier.io](https://www.palmier.io/), GitHub, Y Combinator*

## TL;DR

Palmier Pro is an **open-source, Swift-native video editor for macOS** built to make generative AI a first-class part of the editing workflow. You (or an AI agent) can generate images, video, and audio and edit them on a multi-track timeline without ever leaving the app. Its standout feature is a built-in **local MCP server** that lets external agents (Claude, Codex, Cursor) read and manipulate your project's timeline directly.

- **Company:** Palmier (Y Combinator S24), founded by Marcos & Harrison
- **Platform:** macOS 26 (Tahoe) on Apple Silicon **only**
- **License:** GPL-3.0 (editor, MCP server, and agent chat are open source; generative AI processing is closed source)
- **Website:** https://www.palmier.io/
- **Repo:** https://github.com/palmier-io/palmier-pro (~9k+ stars, latest release ~v0.4.5, Jun 2026)

## What It Is

Palmier Pro positions itself as "the video editor built for AI." Unlike generation platforms (Runway, Higgsfield, Artlist), it is a full non-linear editor (NLE) where generation *lives on the timeline*. The stated "north star" is Adobe Premiere Pro, rebuilt from scratch in Swift with AI integrated into the workflow rather than bolted on.

Two things set it apart from ordinary editors:
1. **Generate AI media inside the timeline** — no bouncing between web tools, downloading, and re-importing.
2. **Agents can operate the editor** — via a built-in agent or an external agent connected over MCP.

## Key Features

### Professional Video Editor
- Multi-track video, audio, image, and text
- Trim, split, speed, opacity, and transform
- Mix your own footage and AI-generated clips on the same timeline
- Import your own media and finish a full cut

### Built-in Generative AI
- Generate video, images, and audio directly in the timeline
- Integrates leading/SOTA models: **Seedance, Kling, Nano Banana Pro**, and more
- AI treated as a *primitive*, not an add-on: each clip tracks its prompt, model, and references so you can iterate in place
- Upscaling and Palmier chat also consume credits

### Agent Integration (MCP)
- Exposes a **local HTTP MCP server** at `http://127.0.0.1:19789/mcp`
- Works with **Claude Desktop / Claude Code, Codex, and Cursor**
- Enable it in settings, then connect from your agent
- Also ships an in-app agent to co-edit the same project

Agents can help with:
- Finding key moments in long videos, auto-captions, file organization
- Creating first-draft edits from raw footage
- Generating b-roll, sound effects, voiceovers, and music dropped straight into the project

Example connection (Claude Code):
```bash
claude mcp add --transport http palmier-pro http://127.0.0.1:19789/mcp
```

Representative MCP tools exposed: `get_timeline`, `get_media`, `inspect_timeline`, `search_media`, `add_clips`, `insert_clips`, `generate_video`, `generate_image`, `add_captions`, `export_project`.

### Export
- **MP4** (H.264, H.265, ProRes)
- **NLE XML** for Adobe Premiere Pro and DaVinci Resolve

## Pricing

The editor and MCP server are **free with no account required**. Credits are only consumed by AI generation (video, image, audio, upscaling, Palmier chat). Editing and export are always free.

| Plan   | Launch Price | Regular Price | Credits/mo | Highlights |
| ------ | ------------ | ------------- | ---------- | ---------- |
| Free   | $0           | $0            | none       | Full multi-track editor, MCP server (Claude/Codex/Cursor), no account |
| Pro    | $29/mo       | $49/mo        | 5,000      | + image, video, audio generation |
| Max    | $69/mo       | $99/mo        | 12,000     | + priority support |
| Custom | Contact sales| —             | Volume     | Private Slack channel, security & procurement support |

- Rough yardstick: **5,000 credits ≈ 333 images or 3–7 minutes** of generated video (varies by model, resolution, duration).
- BYOK (bring your own key) is mentioned as an option for generation auth in some listings.

## Open Source Model

- **Open source:** the video editor (without generative AI), the MCP server, and the agent chat
- **Closed source:** the generative AI processing pipeline
- License: **GPL-3.0**
- Multi-language README (English, Spanish, Chinese, Japanese, Korean, Vietnamese, Hindi, Bengali, Arabic, Italian, Portuguese, French, Russian, Turkish)

## Limitations / Caveats

- **Hard platform lock:** macOS 26 (Tahoe) on Apple Silicon only — no Windows, no Intel Macs, no older macOS.
- **Early-stage editor:** as of mid-2026, reportedly no transitions, masking, or motion graphics yet.
- Generative AI features require login + subscription (or BYOK).

## Relevance to This Project (`ai-video-editor`)

Palmier is a strong reference point for an AI video editor:
- **MCP-as-integration-surface** is a notable architectural choice — exposing timeline operations as agent-callable tools rather than a bespoke plugin API.
- **AI clips as tracked primitives** (prompt + model + references stored per clip) enables non-destructive iteration; worth emulating.
- **Free editor + usage-based credits** is a clean monetization split (open-source core, paid generation).
- Its gaps (transitions, masking, cross-platform) are potential differentiators for a web-based competitor.

## References

- Palmier Pro homepage — https://www.palmier.io/
- Pricing — https://www.palmier.io/pricing
- GitHub repo — https://github.com/palmier-io/palmier-pro
- Y Combinator company page — https://www.ycombinator.com/companies/palmier
- mcp.film listing — https://mcp.film/mcps/palmier-pro/
- eesel AI overview — https://www.eesel.ai/blog/what-is-palmier-ai-video-editor
