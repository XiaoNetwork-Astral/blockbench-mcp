# Contributing to Blockbench MCP

Blockbench MCP is a TypeScript plugin built with Bun. CI uses Bun 1.3.14. The checks below run locally without a GitHub account, editor extension, or AI client. The build only needs Electron's types, so the install command skips dependency scripts and the Electron binary download.

## Setup

```sh
bun install --frozen-lockfile --ignore-scripts
bun run check
bun run build
```

`bun run dev` builds with source maps and `bun run dev:watch` rebuilds on change. To try the plugin, load `dist/blockbench_mcp.js` from Blockbench's plugin dialog. Keep the filename unchanged.

If an installed plugin points to `dist`, build to a separate directory with `bun ./build/index.ts --outdir <absolute-debug-directory> --minify`. Use an isolated Blockbench profile and a disposable model for live tests.

## Code style

This project follows the [Chrome DevTools MCP formatting conventions](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/111def7863257b7a41e67f84f6a59dbb005f639a/prettier.config.js). Run `bun run format` to format TypeScript. Keep mechanical formatting separate from changes in behavior when reviewing a diff.

- Use two spaces, single quotes, trailing commas, and LF. Let Prettier wrap argument lists and method chains.
- Use `camelCase` for local variables and functions, `PascalCase` for types, and descriptive verbs for actions. Keep published MCP keys and host API spellings stable.
- Group imports by dependency and separate independent functions with a blank line. Keep a tool's schema, metadata, and handler easy to find together.
- Write comments in English to explain a host constraint, invariant, or decision that the code alone cannot express. Avoid narrating each statement.
- Prefer a direct implementation. Extract shared code when it owns a distinct responsibility or eliminates repeated behavior.

## Layout

- `index.ts`: plugin entry and registration.
- `server/`: MCP server, tools, resources, prompts, and HTTP transport.
- `src/runtime/toolCatalog.ts`: the runtime tool catalog.
- `src/blockbench/`: native painting, animation, controller and element adapters.
- `src/features/validation/`: validation schemas, geometry checks, snapshots and view capture.
- `ui/`: settings, history, project lock, and server controls.
- `lib/`: domain logic, schemas, reference resolution, Undo handling, and audit storage.
- `prompts/`: bundled prompt sources.
- `tests/`: Bun regression tests.
- `build/`: bundling and artifact verification.

## Tool changes

- Add a focused direct operation to the existing domain module. Do not add command-dispatch wrappers.
- Keep tool names specific and unique; prefer established verbs such as `get`, `list`, `create`, `edit`, `import`, `export`, and `select`.
- Declare whether a tool requires, optionally uses, or does not use the visible project. Set `writableProject: false` only for navigation or metadata operations that must remain available while the explicit lock is active.
- Define schemas without Blockbench globals, validate with Zod, and require an exact UUID when names are ambiguous.
- Creation defaults to the Outliner root, duplication defaults to the original parent, and reparenting requires a destination. Resolve supplied names uniquely; use UUIDs only when names are ambiguous.
- Declare editor state changes accurately, even when they leave the model untouched. A color change is different from a read-only query.
- Validate before side effects. Recheck a mutable target after a queue or file read if it could have changed. Avoid revalidating unchanged input or scanning a whole project per item.
- A mutation owns its Undo edit. Restore partial changes on failure and leave pre-existing edits alone. After an asynchronous read, wrap the synchronous edit in `auditManager.recordEdits(context.audit, ...)` and manage its rollback locally. This keeps user edits during the wait out of the tool's history.
- Arbitrary JavaScript execution and generic click, action, or dialog automation are out of scope.
- Define metadata, a Zod object schema and the typed `execute` callback together with `defineTool`. Export the domain's tool array and include it in `src/runtime/toolCatalog.ts` for registration. Do not add a second registration function or duplicate schema parsing.
- Use the official MCP server types for resources and prompts. For Blockbench 5.1 animation files, use `AnimationCodec` rather than deprecated `Animator.loadFile` or `Animator.buildFile` methods.

Import local `prompts/*.md` files with `with {type: 'text'}`. Bun bundles them directly. Server-wide instructions describe the interface and its safety boundaries. Examples of how to model an asset belong in optional prompts.

## Verification

- `bun run check` checks formatting, runs Oxlint and TypeScript without emitting files, and executes the Bun tests, including MCP protocol tests.
- `bun run build` creates a minified plugin and verifies standalone registration, ID, and version. It does not run the desktop lifecycle.
- For host-dependent changes, check the affected model, Undo/Redo, audit entry, and relevant views in Blockbench. Include the host version and any untested paths in the review.
- Keep local credentials and generated `dist/` files out of commits. Preserve the default loopback binding, authentication, origin checks, and project file boundaries.

## Commits and pull requests

Describe the intent, verification performed, user-visible changes, and any breaking behavior. The project history uses Conventional Commits.

Stable releases use Semantic Versioning (MAJOR.MINOR.PATCH), without a fork-specific suffix. Increment MINOR for compatible public MCP features, PATCH for compatible fixes, and MAJOR for incompatible public API or supported-runtime changes. Reserve prerelease suffixes such as -rc.1 for actual preview releases.
