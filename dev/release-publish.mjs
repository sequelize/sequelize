import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);

const dryRun = argv.some(arg => {
  const [name, value] = arg.split('=', 2);

  return (name === '--dryRun' || name === '--dry-run') && value !== 'false';
});

const tagIndex = argv.findIndex(arg => arg === '--tag' || arg.startsWith('--tag='));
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
