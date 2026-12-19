import { execFileSync } from 'node:child_process';
import changelogRenderer from 'nx/release/changelog-renderer';

const { default: DefaultChangelogRenderer } = changelogRenderer;

function readCommitBody(hash) {
  return execFileSync('git', ['log', '-1', '--format=%b', hash], { encoding: 'utf8' });
}

// eslint-disable-next-line import/no-default-export -- nx loads changelog renderers from the default export
export default class ChangelogRenderer extends DefaultChangelogRenderer {
  formatBreakingChange(change) {
    if (!change.shortHash) {
      return super.formatBreakingChange(change);
    }

    return super.formatBreakingChange({ ...change, body: readCommitBody(change.shortHash) });
  }
}
