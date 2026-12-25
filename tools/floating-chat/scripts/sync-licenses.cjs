// Keep the standalone launcher and hosted license documents in sync with the
// distribution's canonical license and attribution files.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const check = process.argv.includes('--check');
const names = ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md'];
const publicLicenses = path.join(root, 'public', 'licenses');
const documents = names.map((name) => ({
  name,
  text: fs.readFileSync(path.join(root, name), 'utf8'),
}));

function sync(file, text) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return;
  if (check) {
    throw new Error(
      `${path.relative(root, file)} is out of date. Run node scripts/sync-licenses.cjs`
    );
  }
  fs.writeFileSync(file, text);
}

if (!check) fs.mkdirSync(publicLicenses, {recursive: true});
for (const {name, text} of documents) {
  sync(path.join(publicLicenses, name), text);
}

const start = '/*! Floating Chat license notices';
const end = '*/\n\n';
const banner = `${start}\n${documents
  .map(({name, text}) => `\n${name}\n${text}`)
  .join('')}\n${end}`;
const launcher = path.join(root, 'public', 'widget.js');
const source = fs.readFileSync(launcher, 'utf8');
const body = source.startsWith(start)
  ? source.slice(source.indexOf(end) + end.length)
  : source;
sync(launcher, banner + body);
