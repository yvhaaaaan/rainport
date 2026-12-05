import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const directory = path.dirname(fileURLToPath(import.meta.url));
const outputDirectory = process.argv[2] ? path.resolve(process.argv[2]) : directory;
const {outputFiles} = await build({
  entryPoints: [path.join(directory, 'game.mjs')],
  bundle: true, minify: true, write: false, format: 'esm',
  target: 'es2020', charset: 'utf8', legalComments: 'inline',
});

await fs.mkdir(outputDirectory, {recursive: true});
const output = path.join(outputDirectory, 'client.mjs');
const temporary = output + '.' + randomUUID() + '.next';
try {
  await fs.writeFile(temporary, outputFiles[0].contents);
  await fs.rename(temporary, output);
} finally {
  await fs.rm(temporary, {force: true});
}
console.log('已构建链上游戏客户端');

await build({
  entryPoints: [path.join(directory, 'duel-verifier.mjs')],
  outfile: path.join(outputDirectory, 'evm-duel-verifier.mjs'),
  bundle: true, format: 'esm', platform: 'browser', charset: 'utf8', legalComments: 'none',
});
