import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ACP_VERIFIED_VERSIONS,
  isVerifiedRuntime,
  ACP_TARGET_VERSION,
} from '../lib/kernel/runtime.js';
import { textGenerationSupported } from '../lib/kernel/text-generation.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

test('manifest identifies the maintained fork and its provenance', () => {
  assert.equal(pkg.name, 'dsh-orca-bridge');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.repository.url, 'git+https://github.com/lg320531124/dsh-orca-bridge.git');
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.2');
  assert.equal(pkg.peerDependencies['@deepseek-ai/dsh-acp'], '^0.3.0-rc.2');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.ok(pkg.files.includes('orca'));
  assert.ok(pkg.files.includes('docs'));
  assert.match(readFileSync(join(root, 'NOTICE'), 'utf8'), /dsh-acp-door 0\.7\.2/);
  assert.match(readFileSync(join(root, 'LICENSE'), 'utf8'), /dsh-acp-door contributors/);
});

test('bundle patch loads the fork under its own row id', () => {
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8');
  assert.match(patch, /id:\s*orca-bridge/);
  assert.match(patch, /name:\s*dsh-orca-bridge/);
  assert.match(patch, /host:\s*127\.0\.0\.1/);
  assert.match(patch, /port:\s*47821/);
});

test('capability gates check the verified-runtime set, not peer string equality', () => {
  assert.ok(ACP_VERIFIED_VERSIONS.includes('0.2.2-rc.5'));
  assert.ok(ACP_VERIFIED_VERSIONS.includes('0.3.0-rc.2'));
  assert.equal(isVerifiedRuntime('0.3.0-rc.2'), true);
  assert.equal(isVerifiedRuntime('0.3.0-rc.1'), false);
  assert.equal(isVerifiedRuntime(undefined), false);
  // The peer is a SemVer range, so it must never be compared by === to a version.
  assert.notEqual(ACP_TARGET_VERSION, '0.3.0-rc.2');
  const llm = { stream() {} };
  assert.equal(textGenerationSupported(llm, '0.3.0-rc.2'), true);
  assert.equal(textGenerationSupported(llm, '0.3.0-rc.1'), false);
  assert.equal(textGenerationSupported({}, '0.3.0-rc.2'), false);
});

test('orca adapter scripts are present, executable and syntactically valid', () => {
  const wrapper = join(root, 'orca', 'dsh');
  const shim = join(root, 'orca', 'dsh-acp-shim');
  assert.equal(spawnSync('bash', ['-n', wrapper]).status, 0);
  assert.equal(spawnSync(process.execPath, ['--check', shim]).status, 0);
  const wrapperText = readFileSync(wrapper, 'utf8');
  assert.match(wrapperText, /ORCA_DSH_REAL_BIN/);
  assert.match(wrapperText, /ORCA_DSH_WORKSPACE/);
  assert.match(wrapperText, /exec "\$SHIM" "\$@"/);
});
