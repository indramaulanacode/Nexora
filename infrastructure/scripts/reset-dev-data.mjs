#!/usr/bin/env node
// Development chain-data reset.
//
// Never silently deletes data: existing directories are *renamed* with a
// `.deleted-<timestamp>` suffix so an accidental invocation is recoverable, and
// an explicit confirmation flag is required. Only directories under the
// configured data root are eligible; anything else is refused.
import { readdir, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const dataRootArg = args.find((arg) => arg.startsWith('--root='));
const dataRoot = resolve(dataRootArg ? dataRootArg.slice('--root='.length) : '.nexora-data');
const targets = args
  .filter((arg) => arg.startsWith('--node='))
  .map((arg) => arg.slice('--node='.length));
const confirmed = args.includes('--yes');

if (!confirmed) {
  console.error(
    `[nexora] refusing to reset development data at ${dataRoot} without confirmation.\n` +
      '  Usage: npm run reset:dev-data -- --node=1 --yes   (or --all instead of --node)\n' +
      '  Existing directories are renamed to <dir>.deleted-<timestamp>, not deleted.'
  );
  process.exit(1);
}

let entries;
try {
  entries = await readdir(dataRoot, { withFileTypes: true });
} catch (error) {
  if (error.code === 'ENOENT') {
    console.log(`[nexora] no development data directory at ${dataRoot}; nothing to reset.`);
    process.exit(0);
  }
  throw error;
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const wanted = targets.length > 0 && !targets.includes('all') ? new Set(targets) : null;
let renamed = 0;

for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  if (entry.name.includes('.deleted-')) continue;
  const nodeMatch = /^node-(.+)$/.exec(entry.name);
  if (!nodeMatch) {
    console.warn(`[nexora] skipping unexpected entry ${entry.name} (not a node-<id> directory)`);
    continue;
  }
  if (wanted && !wanted.has(nodeMatch[1])) continue;
  const from = join(dataRoot, entry.name);
  const to = `${from}.deleted-${stamp}`;
  await rename(from, to);
  console.log(`[nexora] renamed ${from} -> ${to}`);
  renamed += 1;
}

console.log(
  renamed === 0
    ? '[nexora] no matching node directories found.'
    : `[nexora] renamed ${renamed} director${renamed === 1 ? 'y' : 'ies'}. Delete the .deleted-* directories yourself once you are sure.`
);
