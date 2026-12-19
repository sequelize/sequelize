import changelogRenderer from 'nx/release/changelog-renderer';

const { default: DefaultChangelogRenderer } = changelogRenderer;

const nameStatusLine = /^[ACDMRTUX]\d*\t/;

function stripGitMetadata(message) {
  const lines = message.trimEnd().split('\n');

  if (lines.at(-1) === '"') {
    lines.pop();
  }

  while (lines.length > 0 && (lines.at(-1).trim() === '' || nameStatusLine.test(lines.at(-1)))) {
    lines.pop();
  }

  if (lines.at(-1)?.endsWith('"')) {
    lines[lines.length - 1] = lines.at(-1).slice(0, -1);
  }

  return lines.join('\n');
}

// eslint-disable-next-line import/no-default-export -- nx loads changelog renderers from the default export
export default class ChangelogRenderer extends DefaultChangelogRenderer {
  extractBreakingChangeExplanation(message) {
    return super.extractBreakingChangeExplanation(message && stripGitMetadata(message));
  }
}
