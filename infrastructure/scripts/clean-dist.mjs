#!/usr/bin/env node
// Removes TypeScript build output (packages/*/dist) without touching chain data.
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const packagesDir = join(import.meta.dirname, '..', '..', 'packages');

const entries = await readdir(packagesDir, { withFileTypes: true });
for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  const dist = join(packagesDir, entry.name, 'dist');
  await rm(dist, { recursive: true, force: true });
  console.log(`removed ${dist}`);
}
