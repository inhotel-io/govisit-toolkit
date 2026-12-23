// Generate the customer-facing option reference from the shared registry.
const fs = require('fs');
const path = require('path');
const schema = require('../shared-ui/configuration-schema.json');
const reference = path.join(__dirname, '../docs/configuration-reference.md');
const inline = (value) => `\`${String(value).replace(/\|/g, '\\|')}\``;
const cell = (value) => String(value).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const type = (prop) =>
  prop.options ? prop.options.map(inline).join(', ') : inline(prop.type);
function table(fields, nested = false) {
  const header = nested
    ? ['Code', 'Type', 'Required', 'Purpose', 'Default or fallback']
    : ['Code', 'Type', 'Purpose', 'Default or fallback', 'Legacy aliases'];
  const rows = Object.entries(fields).map(([key, prop]) => {
    if (!prop.fallback) throw new Error(`Document the fallback for ${key}`);
    const fallback = Object.prototype.hasOwnProperty.call(prop, 'default')
      ? `${inline(JSON.stringify(prop.default))}. ${cell(prop.fallback)}`
      : cell(prop.fallback);
    const aliases = [
      ...(prop.aliases || []).map(inline),
      ...(prop.inverted_aliases || []).map(
        (alias) => `${inline(alias)} (inverted)`
      ),
    ];
    return nested
      ? [
          inline(key),
          type(prop),
          prop.required ? 'Yes' : 'No',
          cell(prop.description),
          fallback,
        ]
      : [
          inline(key),
          type(prop),
          cell(prop.description),
          fallback,
          aliases.join(', ') || '—',
        ];
  });
  return [...[header, header.map(() => '---')], ...rows]
    .map((row) => `| ${row.join(' | ')} |`)
    .join('\n');
}
const groups = {};
Object.entries(schema.properties).forEach(([key, prop]) => {
  (groups[prop.component] ||= {})[key] = prop;
});
const sections = Object.entries(groups).map(
  ([name, fields]) => `## ${name}\n\n${table(fields)}`
);
const page =
  [
    '# Floating Chat configuration reference',
    'This reference lists every property in the [shared UI configuration schema](../shared-ui/configuration-schema.json). See the [installation and usage guide](shared-configuration.md) for complete embed examples, hosted profiles, configuration precedence, localization, and theme selection. The same shared codes work in a community embed and a supported managed profile.',
    'All top-level options are optional individually. An installation needs a usable A2A agent card, supplied directly or through `agents`. If an option is omitted, the existing profile and legacy widget settings continue to apply. The fallback column describes what the default widget uses when those sources do not provide a value. Defaults are resolved after overrides so omitted values never replace an existing profile setting.',
    'Text options accept a language map such as `{ "en": "Hello", "cs": "Ahoj" }` or a string. The [translation catalog](../shared-ui/translations.json) contains the built-in UI translations. English examples in the table are localized when a corresponding translation is available. Colors, gradients, dimensions, typography and shadows accept a scalar or a `{ "light": ..., "dark": ... }` theme map. An invalid value is ignored. Ad background, icon and badge image URLs also accept a theme map. URLs require HTTPS (HTTP is permitted on localhost).',
    'Aliases are accepted for compatibility. A canonical code takes precedence when supplied alongside a valid alias. The original scalar Floating Chat settings retain their legacy literal-text and precedence behavior. Inverted analytics aliases maintain their original meaning.',
    ...sections,
    '## Agent entries\n\nEach object in `agents` uses the following fields.\n\n' +
      table(schema.agent_fields, true),
    '## Ad entries\n\nEach object in `ads` uses the following fields.\n\n' +
      table(schema.ad_fields, true),
    '## Existing Floating Chat installation options\n\nThe existing community and managed embed options below continue to work. Omitting `launcher_mode` preserves the existing automatic launcher behavior.\n\n' +
      [
        '| Option | Type | Default or fallback | Purpose |',
        '| --- | --- | --- | --- |',
        '| `position` | `left`, `right` | `right`. An existing profile or server setting can take precedence | Screen side for the launcher and window |',
        '| `iconVariant` | `outlined`, `filled` | Outlined, or existing profile/server selection | Built-in launcher icon |',
        '| `customIconUrl` | URL string | No custom image | Legacy custom launcher image |',
        '| `hideToggleButton` | Boolean | `false`, subject to profile visibility | Hide the automatic launcher |',
        '| `defaultIsOpen`, `isOpenByDefault` | Boolean | `false` | Open automatically |',
        '| `persistOpenState` | Boolean | `false` | Remember launcher open state within its storage mode |',
        '| `popUpInitialMessage` | Boolean or delay in milliseconds | `false`, subject to profile settings | Display the greeting preview |',
        '| `hideOutsideWorkingHours` | Boolean | `false` | Honor a managed assistant’s working-hours status |',
        '| `requireEmailUpfront` | Boolean | `false` or existing server setting | Require an email before sending |',
        '| `showAgentAvailability` | Boolean | `false` or existing server setting | Display availability status |',
        '| `customer` | Object | Empty object | Explicit customer metadata supplied by the website |',
        '| `appearance` | Object | Existing hosted/default appearance | Legacy component graph. See the [assistant appearance guide](../README.md#assistant-appearance-profiles) |',
        '| `debug` | Boolean | `false` | Enable debug logging |',
        '| `onChatLoaded`, `onChatOpened`, `onChatClosed`, `onMessageSent`, `onMessageReceived` | JavaScript functions | No callback | Lifecycle and conversation events |',
        '| `onContactFormSubmit` | JavaScript function | No custom handler | Receive contact submissions for an external agent |',
      ].join('\n'),
    'Use `data-agent-card-url`, the optional `data-brand-profile`, and `data-launcher-mode="basic"` or `data-launcher-mode="flexible"` on the launcher script for a concise embed. The corresponding configuration keys are `agent_card_url`, `brand_profile`, and `launcher_mode`. Existing `data-appearance-profile` and `appearance_profile` remain available to select an assistant appearance profile. See [Brand profiles](../README.md#brand-profiles) and [Launcher modes](../README.md#launcher-modes).',
  ].join('\n\n') + '\n';
if (process.argv.includes('--check')) {
  if (
    !fs.existsSync(reference) ||
    fs.readFileSync(reference, 'utf8') !== page
  ) {
    throw new Error('Run node scripts/sync-configuration-reference.cjs');
  }
} else if (
  !fs.existsSync(reference) ||
  fs.readFileSync(reference, 'utf8') !== page
) {
  fs.writeFileSync(reference, page);
}
