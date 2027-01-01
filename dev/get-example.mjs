/**
 * Returns the code of an example, or of the whole file if no name is given.
 * The website imports this file from its Docusaurus config, which doesn't support `import.meta`.
 *
 * @param {string} source The contents of the example file
 * @param {string} name
 * @param {{ imports?: boolean }} [options] Whether to add the Sequelize imports that the example uses
 * @returns {string}
 */
export function getExample(source, name, { imports = false } = {}) {
  const lines = source.split(/\r?\n/);
  const shown = (name ? findExample(lines, name) : lines)
    .filter(line => !/^\s*\/\/ #(?:end)?region\b/.test(line))
    .map(line => line.replace(/ (?:\/\/ )?#line \S+$/, ''));

  const indent = Math.min(
    ...shown.filter(line => line.trim() !== '').map(line => line.search(/\S/)),
  );
  const code = shown
    .map(line => line.slice(indent))
    .join('\n')
    .trim();

  const usedImports = imports && name ? getUsedImports(source, code) : '';

  return usedImports ? `${usedImports}\n\n${code}` : code;
}

function findExample(lines, name) {
  const isStart = line => line.trim() === `// #region ${name}` || line.endsWith(` #line ${name}`);
  const start = lines.findIndex(isStart);
  if (start === -1) {
    throw new Error(`Example "${name}" not found`);
  }

  if (start !== lines.findLastIndex(isStart)) {
    throw new Error(`Example "${name}" exists more than once`);
  }

  if (lines[start].endsWith(` #line ${name}`)) {
    return [lines[start].replace(/,(?= \/\/ (?:(?! \/\/ ).)*$)/, '')];
  }

  const end = lines.findIndex(
    (line, index) => index > start && line.trim() === `// #endregion ${name}`,
  );
  if (end === -1) {
    throw new Error(`Example "${name}" has no "// #endregion ${name}"`);
  }

  return lines.slice(start + 1, end);
}

function getUsedImports(source, code) {
  const imports = source.matchAll(
    /^import (?<type>type )?\{(?<names>[^}]+)\} from '(?<from>@sequelize\/[^']+)';/gm,
  );

  const identifiers = new Set(code.match(/[\w$]+/g));

  return [...imports]
    .map(({ groups: { from, names, type = '' } }) => {
      const used = names
        .split(',')
        .map(name => name.trim())
        .filter(name =>
          identifiers.has(
            name
              .replace(/^type /, '')
              .split(' as ')
              .at(-1),
          ),
        );

      return used.length > 0 ? `import ${type}{ ${used.join(', ')} } from '${from}';` : '';
    })
    .filter(Boolean)
    .join('\n');
}
