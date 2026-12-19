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

const dryRun = [values.dryRun, values['dry-run']].some(
  value => value === true || value === 'true' || value === '',
);

const args = dryRun
  ? ['pack', '--dry-run']
  : [
      'npm',
      'publish',
      '--tolerate-republish',
      ...(typeof values.tag === 'string' ? ['--tag', values.tag] : []),
    ];

execFileSync('yarn', args, { stdio: 'inherit' });
