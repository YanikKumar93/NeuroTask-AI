import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const outputDirectory = mkdtempSync(join(tmpdir(), 'pcc-tests-'));
const testFiles = [
  'phase2.test.ts',
  'phase3.test.ts',
  'phase4.test.ts',
  'phase5.test.ts',
  'phase6.test.ts',
  'phase7.test.ts',
  'phase8.test.ts',
];

try {
  await build({
    absWorkingDir: root,
    entryPoints: testFiles.map((file) => join('tests', file)),
    bundle: true,
    platform: 'node',
    format: 'esm',
    outExtension: { '.js': '.mjs' },
    outdir: outputDirectory,
  });
  const result = spawnSync(
    process.execPath,
    ['--test', ...testFiles.map((file) => join(outputDirectory, file.replace('.ts', '.mjs')))],
    { stdio: 'inherit' }
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(outputDirectory, { recursive: true, force: true });
}
