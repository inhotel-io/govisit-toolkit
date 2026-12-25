// Verify a self-contained generated chat source distribution without its origin.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

function regionBounds(text) {
  const start = text.indexOf('.Text--markdown {');
  const end = text.indexOf('.CloseIcon {', start);
  if (start < 0 || end < start) throw new Error('Shared Markdown CSS region is missing');
  return {start, end};
}

function readEntry(root, entry) {
  const file = path.resolve(root, entry.path);
  if (!file.startsWith(path.resolve(root) + path.sep)) throw new Error('Invalid generated path');
  const bytes = fs.readFileSync(file);
  if (entry.region === 'markdown') {
    const text = bytes.toString('utf8');
    const {start, end} = regionBounds(text);
    return Buffer.from(text.slice(start, end).trimEnd() + '\n');
  }
  return bytes;
}

function verifyDistribution(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'shared-chat.upstream.json'), 'utf8'));
  for (const entry of manifest.files) {
    const actual = createHash('sha256').update(readEntry(root, entry)).digest('hex');
    if (actual !== entry.sha256)
      throw new Error(`${entry.path} differs from shared chat ${manifest.version}. Update the canonical source and synchronize the tool.`);
  }
  return manifest;
}

if (require.main === module) {
  const root = path.resolve(__dirname, path.basename(__dirname) === 'scripts' ? '..' : '.');
  const manifest = verifyDistribution(root);
  console.log(`Verified ${manifest.files.length} files from shared chat ${manifest.version}.`);
}
module.exports = {verifyDistribution, readEntry, regionBounds};
