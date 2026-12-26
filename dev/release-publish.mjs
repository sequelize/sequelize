import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);

const dryRun = argv.some(arg => {
  const separator = arg.indexOf('=');
  const name = separator === -1 ? arg : arg.slice(0, separator);
  const value = separator === -1 ? undefined : arg.slice(separator + 1);

  return (name === '--dryRun' || name === '--dry-run') && value !== 'false';
});

function getLastOption(name) {
  const index = argv.findLastIndex(arg => arg === name || arg.startsWith(`${name}=`));
  if (index === -1) {
    return null;
  }

  return argv[index] === name ? argv[index + 1] : argv[index].slice(name.length + 1);
}

const tag = getLastOption('--tag');
const registry = getLastOption('--registry');

const args = dryRun
  ? ['pack', '--dry-run']
  : ['npm', 'publish', '--tolerate-republish', ...(tag ? ['--tag', tag] : [])];

execFileSync('yarn', args, {
  stdio: 'inherit',
  env: { ...process.env, ...(registry && { YARN_NPM_PUBLISH_REGISTRY: registry }) },
});
