import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);

const dryRun = argv.some(arg => {
  const separator = arg.indexOf('=');
  const name = separator === -1 ? arg : arg.slice(0, separator);
  const value = separator === -1 ? undefined : arg.slice(separator + 1);

  return (name === '--dryRun' || name === '--dry-run') && value !== 'false';
});

const tagIndex = argv.findLastIndex(arg => arg === '--tag' || arg.startsWith('--tag='));
const tag =
  tagIndex === -1
    ? undefined
    : argv[tagIndex] === '--tag'
      ? argv[tagIndex + 1]
      : argv[tagIndex].slice('--tag='.length);

const args = dryRun
  ? ['pack', '--dry-run']
  : ['npm', 'publish', '--tolerate-republish', ...(tag ? ['--tag', tag] : [])];

execFileSync('yarn', args, { stdio: 'inherit' });
