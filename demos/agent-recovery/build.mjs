import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const output = resolve(dir, '../../public/lessons/agent-recovery/index.html');
const read = (name) => readFileSync(resolve(dir, name), 'utf8').replace(/\r\n?/g, '\n');
const script = read('recovery.js');
const style = read('lesson.css');
if (/<\/script[\s>]/i.test(script) || /<\/style[\s>]/i.test(style)) {
  throw new Error('Raw text contains a closing HTML tag.');
}
const hash = (text) => createHash('sha256').update(text, 'utf8').digest('base64');
const values = { SCRIPT: script, STYLE: style, SCRIPT_HASH: hash(script), STYLE_HASH: hash(style) };
const result = read('template.html').replace(/@@([A-Z_]+)@@/g, (_, key) => {
  if (!(key in values)) throw new Error('Unknown template slot: ' + key);
  return values[key];
});
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== result) throw new Error('Generated lesson is out of date.');
  console.log('Generated lesson matches its inputs.');
} else {
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, result, 'utf8');
  console.log('Generated public/lessons/agent-recovery/index.html.');
}
