import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shimPath = join(root, 'orca', 'dsh-acp-shim');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(fn, ms = 4000) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    if (fn()) return true;
    await delay(20);
  }
  return false;
}

test('shim rewrites session/new cwd to ORCA_DSH_WORKSPACE and injects bot home context', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-orca-shim-test-'))
  const bot = join(dir, 'bot')
  const workspace = join(dir, 'workspace')
  mkdirSync(bot)
  writeFileSync(join(bot, 'AGENTS.md'), '# test\nYou are test. This folder is your home.\n')
  writeFileSync(join(bot, 'SOUL.md'), '# test\nI am test.\n')
  writeFileSync(join(bot, 'MEMORY.md'), '# Memory\n')
  const received = []
  const server = net.createServer((socket) => {
    let buffer = ''
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index)
        buffer = buffer.slice(index + 1)
        if (!line.trim()) continue
        const frame = JSON.parse(line)
        received.push(frame)
        if (frame.method === 'session/new') {
          socket.write(JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: { sessionId: 'sess-test' } }) + '\n')
        }
        if (frame.method === 'session/prompt') {
          socket.write(JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: { stopReason: 'end_turn' } }) + '\n')
        }
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const child = spawn(process.execPath, [shimPath], {
    env: {
      ...process.env,
      DSH_ACP_DOOR_PORT: String(port),
      ORCA_DSH_WORKSPACE: workspace,
      ORCA_DSH_BOT_HOME: bot,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  if (process.env.DEBUG_SHIM) child.stderr.on('data', (chunk) => process.stderr.write('[shim] ' + chunk))
  try {
    // An unrelated pass-through frame must keep its newline delimiter.
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n')
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: bot, mcpServers: [] } }) + '\n')
    assert.equal(await waitFor(() => received.some((frame) => frame.method === 'session/new')), true)
    assert.equal(received.find((frame) => frame.method === 'initialize').id, 1)
    const created = received.find((frame) => frame.method === 'session/new')
    assert.equal(created.params.cwd, workspace)
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'session/prompt', params: { sessionId: 'sess-test', prompt: [{ type: 'text', text: 'ping' }] } }) + '\n')
    assert.equal(await waitFor(() => received.some((frame) => frame.method === 'session/prompt')), true)
    const prompt = received.find((frame) => frame.method === 'session/prompt')
    assert.equal(prompt.params.prompt.length, 2)
    assert.equal(prompt.params.prompt[1].text, 'ping')
    const injected = prompt.params.prompt[0].text
    assert.match(injected, /Your bot home is: /)
    assert.ok(injected.includes(bot))
    assert.ok(injected.includes(workspace))
    assert.match(injected, /You are test\. Your bot home is /)
    assert.doesNotMatch(injected, /This folder is your home/)
    // A second prompt in the same session is not injected again.
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'session/prompt', params: { sessionId: 'sess-test', prompt: [{ type: 'text', text: 'again' }] } }) + '\n')
    assert.equal(await waitFor(() => received.filter((frame) => frame.method === 'session/prompt').length === 2), true)
    const second = received.filter((frame) => frame.method === 'session/prompt')[1]
    assert.equal(second.params.prompt.length, 1)
  } finally {
    child.stdin.end()
    child.kill()
    server.close()
    await delay(100)
    rmSync(dir, { recursive: true, force: true })
  }
});
