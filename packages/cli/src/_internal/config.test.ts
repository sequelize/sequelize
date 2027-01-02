import { fileUrlToDirname } from '@sequelize/utils/node';
import { expect } from 'chai';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const cli = join(fileUrlToDirname(import.meta.url), '..', '..', 'bin', 'run.js');

describe('config', () => {
  const vars = { root: '', project: '' };

  beforeEach(async () => {
    vars.root = await realpath(await mkdtemp(join(tmpdir(), 'sequelize-cli-')));
    vars.project = join(vars.root, 'project');
    await mkdir(vars.project);
  });

  afterEach(async () => {
    await rm(vars.root, { recursive: true, force: true });
  });

  async function getFolder(command: 'migration' | 'seed', config: object): Promise<string> {
    await writeFile(join(vars.project, '.sequelizerc.json'), JSON.stringify(config));
    const { stdout } = await execFileAsync(
      process.execPath,
      [cli, command, 'generate', '--format=sql', '--name=test', '--json'],
      { cwd: vars.project },
    );

    return dirname(JSON.parse(stdout).path);
  }

  for (const [command, option, defaultFolder] of [
    ['migration', 'migrationFolder', 'migrations'],
    ['seed', 'seedFolder', 'seeds'],
  ] as const) {
    describe(option, () => {
      it(`defaults to "${defaultFolder}" next to the config file`, async () => {
        expect(await getFolder(command, {})).to.equal(join(vars.project, defaultFolder));
      });

      it('resolves relative paths from the folder of the config file', async () => {
        expect(await getFolder(command, { [option]: 'db/files' })).to.equal(
          join(vars.project, 'db', 'files'),
        );
        expect(await getFolder(command, { [option]: '../files' })).to.equal(
          join(vars.root, 'files'),
        );
      });

      it('uses absolute paths as they are', async () => {
        const folder = join(vars.root, 'absolute');

        expect(await getFolder(command, { [option]: folder })).to.equal(folder);
      });
    });
  }
});
