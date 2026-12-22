// Embed the portable resolver in the committed host bundle (whose original
// build configuration is unavailable). The iframe imports the same source.
const fs = require('fs');
const path = require('path');
const {createUIConfig} = require('../shared-ui/configuration');
const {createLauncherModes} = require('../shared-ui/launcher-modes');
const schema = require('../shared-ui/configuration-schema.json');
const catalog = require('../shared-ui/translations.json');
const file = path.join(__dirname, '../public/widget.js');
const start = '    // shared-ui:start';
const end = '    // shared-ui:end';
const block = `${start}\n    var sharedUI = (${createUIConfig.toString()})(${JSON.stringify(
  schema
)}, ${JSON.stringify(
  catalog
)});\n    var launcherModes = (${createLauncherModes.toString()})();\n${end}`;
const before = fs.readFileSync(file, 'utf8');
const after = before.includes(start)
  ? before.slice(0, before.indexOf(start)) +
    block +
    before.slice(before.indexOf(end) + end.length)
  : before.replace(
      '    var ye = function () {},',
      block + '\n\n    var ye = function () {},'
    );
if (process.argv.includes('--check')) {
  if (after !== before) throw new Error('Run node scripts/sync-ui-config.cjs');
} else if (before !== after) fs.writeFileSync(file, after);
