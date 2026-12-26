import ScientificIO from '../outputs/modules/02-scientific-io.js';
import {readFileSync} from 'node:fs';
function load(file, name) {
  const code = readFileSync(new URL('../outputs/modules/' + file + '.js', import.meta.url),'utf8');
  return new Function('ScientificIO',code + '\nreturn ' + name)(ScientificIO);
}
export const Science = load('01-science','Science');
export const Runtime = load('03-runtime','Runtime');
