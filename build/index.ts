import {watch} from 'node:fs';
import {mkdir, copyFile, rename, rm} from 'node:fs/promises';
import {resolve, join, normalize, relative, sep} from 'node:path';
import {log, c, isCleanMode, isProduction, isWatchMode} from './utils';
import {blockbenchCompatPlugin, textFileLoaderPlugin} from './plugins';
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
const entryFile = resolve('./index.ts');

async function cleanOutputDir() {
  // Only remove files this builder owns; an alternate directory may contain other work.
  for (const filename of [
    PLUGIN_FILENAME,
    `${PLUGIN_FILENAME}.map`,
    'index.js',
    'index.js.map',
    'icon.svg',
    'about.md',
    'THIRD_PARTY_NOTICES.md',
  ]) {
    await rm(join(OUTPUT_DIR, filename), {force: true});
  }
}

// Function to handle the build process
async function buildPlugin(): Promise<boolean> {
  // Ensure output directory exists
  try {
    await mkdir(OUTPUT_DIR, {recursive: true});
  } catch (error: unknown) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code !== 'EEXIST'
    ) {
      log.header(`${c.red}[Build] Error${c.reset}`);
      log.error(`Error creating output directory: ${error}`);
      return false;
    }
  }

  // Build the plugin
  const result = await Bun.build({
    entrypoints: [entryFile],
    outdir: OUTPUT_DIR,
    target: 'node',
    format: 'cjs',
    sourcemap: Bun.argv.includes('--sourcemap') ? 'external' : 'none',
    plugins: [blockbenchCompatPlugin, textFileLoaderPlugin],
    external: [
      'three',
      // Native modules that require permission in Blockbench v5.0+
      'node:module',
      'node:fs',
      'node:fs/promises',
      'node:child_process',
      'node:https',
      'node:net',
      'node:tls',
      'node:util',
      'node:os',
      'node:v8',
      'child_process',
      'https',
      'net',
      'tls',
      'util',
      'os',
      'v8',
    ],
    minify: isProduction,
    // Compile-time constants for dead code elimination
    define: {
      'process.env.NODE_ENV': isProduction ? '"production"' : '"development"',
      __DEV__: isProduction ? 'false' : 'true',
    },
    // Remove debugger statements in production
    drop: isProduction ? ['debugger'] : [],
  });

  if (!result.success) {
    log.header(`${c.red}[Build] Failed${c.reset}`);
    for (const message of result.logs) {
      log.error(String(message));
    }
    return false;
  }

  log.header('[Build] Assets');

  const iconSource = resolve('./icon.svg');
  const iconDest = join(OUTPUT_DIR, 'icon.svg');

  if (await Bun.file(iconSource).exists()) {
    await copyFile(iconSource, iconDest);
    log.step(`Copied ${c.cyan}icon.svg${c.reset}`);
  }

  const indexFile = join(OUTPUT_DIR, 'index.js');
  // Blockbench derives a locally loaded plugin's temporary ID from its base
  // filename before evaluating the bundle. It then requires Plugin.register()
  // to use that exact ID, so the distributable must be named after PLUGIN_ID.
  const pluginFile = join(OUTPUT_DIR, PLUGIN_FILENAME);

  if (await Bun.file(indexFile).exists()) {
    await rename(indexFile, pluginFile);
    log.step(
      `Renamed ${c.gray}index.js${c.reset} → ${c.cyan}${PLUGIN_FILENAME}${c.reset}`,
    );
  }

  const pluginBunFile = Bun.file(pluginFile);
  if (await pluginBunFile.exists()) {
    const pluginContent = await pluginBunFile.text();
    const banner = /* js */ `/* v${VERSION} */
let process = requireNativeModule('process');`;
    // The SDK bundle contains two empty SSE `data: ` lines. Removing the
    // insignificant trailing space keeps the tracked distributable clean.
    const normalizedContent = pluginContent.replace(/^data: $/gm, 'data:');
    const finalContent = normalizedContent.startsWith(banner)
      ? normalizedContent
      : banner + normalizedContent;
    await Bun.write(pluginFile, finalContent);
    verifyBlockbenchPluginArtifact(finalContent, {
      id: PLUGIN_ID,
      version: VERSION,
    });
    log.step(
      `Verified standalone registration for ${c.cyan}${PLUGIN_ID}${c.reset}`,
    );
  }

  // Rename the sourcemap file
  const indexMapFile = join(OUTPUT_DIR, 'index.js.map');
  const pluginMapFile = join(OUTPUT_DIR, `${PLUGIN_FILENAME}.map`);

  if (await Bun.file(indexMapFile).exists()) {
    await rename(indexMapFile, pluginMapFile);
    log.step(
      `Renamed ${c.gray}index.js.map${c.reset} → ${c.cyan}${PLUGIN_FILENAME}.map${c.reset}`,
    );
  }

  // Copy the README file
  const readmeSource = resolve('./about.md');
  const readmeDest = join(OUTPUT_DIR, 'about.md');

  if (await Bun.file(readmeSource).exists()) {
    await copyFile(readmeSource, readmeDest);
    log.step(`Copied ${c.cyan}about.md${c.reset}`);
  }

  const noticesSource = resolve('./THIRD_PARTY_NOTICES.md');
  const noticesDest = join(OUTPUT_DIR, 'THIRD_PARTY_NOTICES.md');
  if (await Bun.file(noticesSource).exists()) {
    await copyFile(noticesSource, noticesDest);
    log.step(`Copied ${c.cyan}THIRD_PARTY_NOTICES.md${c.reset}`);
  }

  return true;
}

// Function to watch for file changes
function watchFiles() {
  log.info('[Build] Watching for changes...');

  // Build serialization to prevent overlapping builds
  let currentBuild: Promise<void> | null = null;
  let pendingRebuild = false;

  async function queueRebuild(filename: string) {
    // If a build is in progress, mark as pending and return
    if (currentBuild) {
      pendingRebuild = true;
      return;
    }

    // Start the build
    currentBuild = (async () => {
      do {
        pendingRebuild = false;
        log.header(`${c.yellow}[Build] Rebuild${c.reset}`);
        log.step(`File changed: ${c.cyan}${filename}${c.reset}`);
        await cleanOutputDir();
        await buildPlugin();
        log.success('Rebuild complete');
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

    // Normalize filename for consistent comparison
    const normalizedFilename = normalize(filename);

    // Ignore output directory (compare normalized paths)
    if (
      normalizedFilename === OUTPUT_DIR_NAME ||
      normalizedFilename.startsWith(`${OUTPUT_DIR_NAME}${sep}`)
    ) {
      return;
    }

    // Ignore other non-source files
    if (
      normalizedFilename.endsWith('.js.map') ||
      normalizedFilename.includes('.git') ||
      normalizedFilename.startsWith(`node_modules${sep}`) ||
      normalizedFilename === 'node_modules'
    ) {
      return;
    }

    queueRebuild(filename);
  });

  // Handle process termination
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

  if (isWatchMode) {
    log.info('Building with watch mode...');
    const success = await buildPlugin();
    if (success) {
      log.success(
        `Initial build completed. Output in ${c.cyan}${OUTPUT_DIR}${c.reset}`,
      );
      watchFiles();
    }
  } else {
    log.info('Building...');
    const success = await buildPlugin();
    if (success) {
      log.success(
        `Build completed. Output in ${c.cyan}${OUTPUT_DIR}${c.reset}`,
      );
    }
    if (!success) {
      process.exit(1);
    }
  }
}

main().catch(err => {
  log.header(`${c.red}[Build] Fatal Error${c.reset}`);
  log.error(String(err));
  process.exit(1);
});
