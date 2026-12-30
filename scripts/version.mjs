import fs from 'node:fs';
export const version=fs.readFileSync('VERSION','utf8').trim();
if(!/^\d+\.\d+\.\d+[a-z]?$/.test(version))throw Error('Invalid VERSION');
const sync=process.argv[1].endsWith('/version.mjs');
function check(file,expected){
  if(fs.readFileSync(file,'utf8')===expected)return;
  if(!sync)throw Error(file+' has drifted. Run npm run version:sync');
  fs.writeFileSync(file,expected);
}
for(const file of ['package.json','package-lock.json']){
  const json=JSON.parse(fs.readFileSync(file));
  json.version=version.replace(/([a-z])$/,'-$1');
  if(json.packages)json.packages[''].version=json.version;
  check(file,JSON.stringify(json,null,2)+'\n');
}
for(const file of ['outputs/TomoSpace.html','outputs/modules/02-welcome.js','outputs/modules/08-project-io.js','remote.html','tomospace','cli_bridge.py','install-cli.sh','install-system.sh','install-web.sh','deploy/bootstrap.sh']){
  const input=fs.readFileSync(file,'utf8');
  const output=input.replace(/(?<![\d.])0\.\d+\.\d+[a-z]?\b/g,(v,i)=>input[i-1]==='.'||input[i+v.length]==='.'?v:version);
  if(!output.includes(version))throw Error('Missing version in '+file);
  check(file,output);
}
