import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    dryRun: { type: 'string' },
    tag: { type: 'string' },
  },
  strict: false,
});

const dryRun = values.dryRun === true || values.dryRun === 'true' || values.dryRun === '';

const args = dryRun
  ? ['pack', '--dry-run']
  : [
      'npm',
      'publish',
      '--tolerate-republish',
      ...(typeof values.tag === 'string' ? ['--tag', values.tag] : []),
    ];

execFileSync('yarn', args, { stdio: 'inherit' });
