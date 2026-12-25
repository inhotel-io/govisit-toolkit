import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = fileURLToPath(new URL('../scripts/', import.meta.url));
const syncScript = path.join(scripts, 'sync-chat-tool.sh');
const floatingScript = path.join(scripts, 'sync-floating-chat.sh');
const verifyScript = path.join(scripts, 'verify-chat-tool.sh');

function git(directory, ...args) {
  return execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim();
}
function run(directory, script, ...args) {
  return spawnSync('bash', [script, ...args], { cwd: directory, encoding: 'utf8' });
}
async function repository(directory) {
  await mkdir(directory);
  git(directory, 'init', '-q');
  git(directory, 'config', 'user.name', 'Chat sync tests');
  git(directory, 'config', 'user.email', 'chat-sync@example.com');
  git(directory, 'config', 'core.filemode', 'true');
  git(directory, 'commit', '-qm', 'Initial repository', '--allow-empty');
}
function commit(directory, message) {
  git(directory, 'add', '.');
  git(directory, 'commit', '-qm', message);
  return git(directory, 'rev-parse', 'HEAD');
}
function assertSuccess(result) {
  assert.equal(result.status, 0, result.stderr);
}

for (const name of ['floating-chat', 'focus-chat']) {
  test(`${name} mirror sync pins the complete tool, handles updates and rejects drift`, async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'chat-sync-'));
    const source = path.join(directory, 'source');
    const target = path.join(directory, 'target');
    const tool = `tools/${name}`;
    const provenance = `${tool}.upstream.json`;
    try {
      await repository(source);
      await repository(target);
      const absent = run(target, syncScript, name, source);
      assert.notEqual(absent.status, 0);
      assert.match(absent.stderr, /no tracked/);
      assert.equal(git(target, 'status', '--porcelain'), '');

      await mkdir(path.join(source, tool), { recursive: true });
      await writeFile(path.join(source, tool, 'old.js'), 'first\n');
      await writeFile(path.join(source, tool, 'run.sh'), '#!/bin/sh\n');
      await chmod(path.join(source, tool, 'run.sh'), 0o755);
      await writeFile(path.join(source, 'unrelated.txt'), 'keep out of mirror');
      const firstRevision = commit(source, 'Initial tool');
      await writeFile(path.join(target, 'unrelated.txt'), 'keep in mirror');
      commit(target, 'Unrelated target file');
      await writeFile(path.join(source, tool, 'run.sh'), '#!/bin/sh\n# uncommitted\n');
      const firstSync = name === 'floating-chat'
        ? run(target, floatingScript, source, firstRevision)
        : run(target, syncScript, name, source, firstRevision);
      assertSuccess(firstSync);
      const firstTree = git(source, 'rev-parse', `${firstRevision}:${tool}`);
      assert.equal(git(target, 'rev-parse', `${git(target, 'write-tree')}:${tool}`), firstTree);
      assert.equal(await readFile(path.join(target, tool, 'run.sh'), 'utf8'), '#!/bin/sh\n');
      commit(target, 'Import tool');
      assertSuccess(run(target, verifyScript, name, source));
      assertSuccess(run(target, syncScript, name, source, firstRevision));
      assert.equal(git(target, 'status', '--porcelain'), '');
      const manifest = JSON.parse(await readFile(path.join(target, provenance), 'utf8'));
      assert.equal(manifest.revision, firstRevision);
      assert.equal(manifest.tree, firstTree);

      await rm(path.join(source, tool, 'old.js'));
      await writeFile(path.join(source, tool, 'new.js'), 'new\n');
      const secondRevision = commit(source, 'Update tool');
      await writeFile(path.join(target, tool, 'run.sh'), 'local edits');
      const dirtyVerification = run(target, verifyScript, name, source);
      assert.notEqual(dirtyVerification.status, 0);
      assert.match(dirtyVerification.stderr, /Uncommitted/);
      const dirty = run(target, syncScript, name, source);
      assert.notEqual(dirty.status, 0);
      assert.match(dirty.stderr, /Commit or stash/);
      assert.equal(await readFile(path.join(target, tool, 'run.sh'), 'utf8'), 'local edits');
      git(target, 'restore', `${tool}/run.sh`);
      assertSuccess(run(target, syncScript, name, source));
      const secondTree = git(source, 'rev-parse', `${secondRevision}:${tool}`);
      assert.equal(git(target, 'rev-parse', `${git(target, 'write-tree')}:${tool}`), secondTree);
      await assert.rejects(readFile(path.join(target, tool, 'old.js')), { code: 'ENOENT' });
      assert.equal(await readFile(path.join(target, 'unrelated.txt'), 'utf8'), 'keep in mirror');
      commit(target, 'Update mirror');
      assertSuccess(run(target, verifyScript, name, source));
      assertSuccess(run(target, syncScript, name, source));
      assert.equal(git(target, 'status', '--porcelain'), '');

      await writeFile(path.join(target, tool, 'new.js'), 'committed drift');
      commit(target, 'Drift');
      const drift = run(target, syncScript, name, source);
      assert.notEqual(drift.status, 0);
      assert.match(drift.stderr, /drifted/);
      assert.equal(await readFile(path.join(target, tool, 'new.js'), 'utf8'), 'committed drift');
      assert.equal(git(target, 'status', '--porcelain'), '');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}
