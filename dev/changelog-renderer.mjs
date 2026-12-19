import changelogRenderer from 'nx/release/changelog-renderer';

const { default: DefaultChangelogRenderer } = changelogRenderer;

const trailingGitMetadata = /"(?:\s*[ACDMRTUX]\d*\t[^\n]*)*\s*"?\s*$/;

// eslint-disable-next-line import/no-default-export -- nx loads changelog renderers from the default export
export default class ChangelogRenderer extends DefaultChangelogRenderer {
  extractBreakingChangeExplanation(message) {
    return super.extractBreakingChangeExplanation(message?.replace(trailingGitMetadata, ''));
  }
}
