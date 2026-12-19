import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    dryRun: { type: 'string' },
    'dry-run': { type: 'string' },
    tag: { type: 'string' },
  },
  strict: false,
});

const dryRunValue = values.dryRun ?? values['dry-run'];
const dryRun = dryRunValue === true || dryRunValue === 'true' || dryRunValue === '';

const args = dryRun
  ? ['pack', '--dry-run']
  : [
      'npm',
      'publish',
      '--tolerate-republish',
      ...(typeof values.tag === 'string' ? ['--tag', values.tag] : []),
    ];

execFileSync('yarn', args, { stdio: 'inherit' });
