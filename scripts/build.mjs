// The modular application is source. Build into a separate, clean staging directory.
import {version} from './version.mjs';
import fs from 'node:fs';
import {Script} from 'node:vm';
const html=fs.readFileSync('outputs/TomoSpace.html','utf8');
const files=Array.from(html.matchAll(/(?:src|href)="modules\/([\w.-]+)"/g),m=>m[1]);
const modules=fs.readdirSync('outputs/modules').filter(x=>/\.(css|js)$/.test(x));
if(files.length!==modules.length||modules.some(x=>!files.includes(x)))throw Error("HTML and modules disagree");
let source='';
for(const f of files){
 const code=fs.readFileSync('outputs/modules/'+f,'utf8');
 if(f.endsWith('.js')){
   new Script(code,{filename:f});
   source+=code+'\n;\n';
 }
}
new Script(source); // Duplicate global bindings across classic scripts.
const dir=fs.mkdtempSync('./.build-');
fs.cpSync('outputs',dir+'/outputs',{recursive:true});
fs.mkdirSync('dist',{recursive:true});
fs.rmSync('dist/outputs',{recursive:true,force:true});
fs.renameSync(dir+'/outputs','dist/outputs');
fs.rmdirSync(dir);
console.log('TomoSpace '+version+' · checked '+files.length+' modules, staged dist/outputs');
