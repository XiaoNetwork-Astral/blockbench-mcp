import {watch} from 'node:fs';
import {mkdir, copyFile, rm} from 'node:fs/promises';
import {resolve, join, normalize, relative, sep} from 'node:path';
import {log, c, isCleanMode, isProduction, isWatchMode} from './utils';
import {verifyBlockbenchPluginArtifact} from './artifact-verifier';
import {PLUGIN_FILENAME, PLUGIN_ID, VERSION} from '../lib/constants';

const outputArgument = Bun.argv.indexOf('--outdir');
if (
  outputArgument !== -1 &&
  (!Bun.argv[outputArgument + 1] ||
    Bun.argv[outputArgument + 1].startsWith('--'))
) {
  throw new Error('--outdir requires an output directory.');
}
const OUTPUT_DIR = resolve(
  outputArgument === -1 ? './dist' : Bun.argv[outputArgument + 1],
);
if (OUTPUT_DIR === resolve('.'))
  throw new Error(
    'The source root cannot be used as the build output directory.',
  );
const OUTPUT_DIR_NAME = relative(resolve('.'), OUTPUT_DIR);
const assets = ['icon.svg', 'about.md', 'THIRD_PARTY_NOTICES.md'];

async function cleanOutputDir() {
  // Only remove files this builder owns; an alternate directory may contain other work.
  for (const filename of [
    PLUGIN_FILENAME,
    `${PLUGIN_FILENAME}.map`,
    ...assets,
  ]) {
    await rm(join(OUTPUT_DIR, filename), {force: true});
  }
}

async function buildPlugin(): Promise<boolean> {
  await mkdir(OUTPUT_DIR, {recursive: true});

  // Blockbench's renderer provides browser APIs. The SDK's Node entry would
  // load process for a stdio transport that this HTTP plugin never uses.
  const result = await Bun.build({
    entrypoints: ['./index.ts'],
    outdir: OUTPUT_DIR,
    target: 'browser',
    format: 'iife',
    // Blockbench uses the local filename as the registration ID.
    naming: {entry: PLUGIN_FILENAME},
    banner: `/* v${VERSION} */`,
    loader: {'.css': 'text', '.html': 'text'},
    sourcemap: Bun.argv.includes('--sourcemap') ? 'external' : 'none',
    external: ['three'],
    minify: isProduction,
    define: {
      'process.env.NODE_ENV': isProduction ? '"production"' : '"development"',
    },
    drop: isProduction ? ['debugger'] : [],
  });

  if (!result.success) {
    log.header(`${c.red}[Build] Failed${c.reset}`);
    for (const message of result.logs) {
      log.error(String(message));
    }
    return false;
  }

  const source = await Bun.file(join(OUTPUT_DIR, PLUGIN_FILENAME)).text();
  verifyBlockbenchPluginArtifact(source, {id: PLUGIN_ID, version: VERSION});
  log.step(
    `Verified standalone registration for ${c.cyan}${PLUGIN_ID}${c.reset}`,
  );

  for (const asset of assets) {
    await copyFile(resolve(asset), join(OUTPUT_DIR, asset));
    log.step(`Copied ${c.cyan}${asset}${c.reset}`);
  }
  return true;
}

function watchFiles() {
  log.info('[Build] Watching for changes...');

  // Build serialization to prevent overlapping builds
  let currentBuild: Promise<void> | null = null;
  let pendingRebuild = false;

  async function queueRebuild(filename: string) {
    if (currentBuild) {
      pendingRebuild = true;
      return;
    }

    currentBuild = (async () => {
      do {
        pendingRebuild = false;
        log.header(`${c.yellow}[Build] Rebuild${c.reset}`);
        log.step(`File changed: ${c.cyan}${filename}${c.reset}`);
        await cleanOutputDir();
        if (await buildPlugin()) log.success('Rebuild complete');
      } while (pendingRebuild);
    })();

    try {
      await currentBuild;
    } finally {
      currentBuild = null;
    }
  }

  const watcher = watch('./', {recursive: true}, (_eventType, filename) => {
    if (!filename) return;

    const normalizedFilename = normalize(filename);

    if (
      normalizedFilename === OUTPUT_DIR_NAME ||
      normalizedFilename.startsWith(`${OUTPUT_DIR_NAME}${sep}`)
    ) {
      return;
    }

    if (
      normalizedFilename.endsWith('.js.map') ||
      normalizedFilename.startsWith('.') ||
      normalizedFilename.startsWith(`node_modules${sep}`) ||
      normalizedFilename === 'node_modules'
    ) {
      return;
    }

    queueRebuild(filename);
  });

  process.on('SIGINT', () => {
    watcher.close();
    log.dim('[Build] Watch mode stopped');
    process.exit(0);
  });
}

async function main() {
  log.header('[Build] MCP Plugin');

  if (isCleanMode) {
    await cleanOutputDir();
  }

  if (!(await buildPlugin())) {
    process.exitCode = 1;
    return;
  }
  log.success(`Build completed. Output in ${c.cyan}${OUTPUT_DIR}${c.reset}`);
  if (isWatchMode) watchFiles();
}

main().catch(err => {
  log.header(`${c.red}[Build] Fatal Error${c.reset}`);
  log.error(String(err));
  process.exit(1);
});
