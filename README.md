# Blockbench MCP

Blockbench MCP runs in the Blockbench desktop application. Use a compatible Streamable HTTP client to inspect and edit the visible model. The default connection requires Bearer authentication. You can use your preferred editor without a separate bridge process.

This repository is derived from Jason J. Gardner's `blockbench-mcp-plugin` and is not an official release of the upstream project.

## Features

- Modeling, texturing, UVs, animation, materials, projects, and import/export.
- Native locators, null objects, billboards, bounding boxes and spline control points, plus animation controllers, animation codecs, layered texture resizing and format capability discovery.
- 138 core tools and 14 YSM tools. Enabling the Hytale plugin adds 12 experimental tools.
- Every tool has an operation-specific schema. There are no grouped `command.action` envelopes.
- Project tools act on the tab visible when each call begins. Use `select_project` to switch tabs. Bundled prompts are optional references. You choose how to structure, edit, and review a model.
- Experimental validation tools provide transformed contact analysis, typed UV checks, project-scoped in-memory snapshots (the latest eight per project), repeatable camera/debug passes, occluder evidence, and native-animation pose sweeps.
- YSM tools configure a folder-scoped workspace, synchronize model extensions, discover JSONC sidecars, inspect and simulate source-backed Molang, render clone-only pose previews, and preview or apply targeted one-file edits.
- Projects can be explicitly made read-only for both the user and MCP while camera navigation and inspection remain available.
- The local MCP server listens on `127.0.0.1` by default and uses Bearer authentication.
- Persistent per-project operation records, Undo/Redo, and Collection organization that does not change the bone hierarchy.

## Build

The development environment uses [Bun](https://bun.sh/). CI runs Bun 1.3.14.

```powershell
bun install --frozen-lockfile --ignore-scripts
bun run check
bun run build
```

The installable file is `dist/blockbench_mcp.js`. Use `bun run dev` for a development build.

Requires Blockbench 5.1 or later. The server uses MCP SDK 2 and supports both the 2026-07-28 protocol and stateless 2025 clients. Use `bun ./build/index.ts --outdir <absolute-debug-directory> --minify` to test without replacing an installed `dist` artifact.

## Installation

1. In the Blockbench desktop application, open “File → Plugins.”
2. Select “Load Plugin from File.”
3. Load `dist/blockbench_mcp.js` with its original filename.
4. If the old instance is still running after an update, restart Blockbench.

See [llms-install.md](llms-install.md) for client connection examples.

## Development Documentation

See [CONTRIBUTING.md](CONTRIBUTING.md) for the project layout, code style, and local checks.

## License

See [LICENSE](LICENSE) for the `GPL-3.0-only` terms and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for bundled dependency and compatibility-source notices.
