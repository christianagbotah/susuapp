// Render exact production candidate units except for the hosted runner's Node path.
import {writeFileSync,lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {renderWorkspaceServices} from '../control-plane/src/workspace-systemd.mjs';
const [dir,releaseSha,node]=process.argv.slice(2);
if(process.argv.length!==5||process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||releaseSha!==process.env.GITHUB_SHA||!dir?.startsWith(process.env.RUNNER_TEMP+'/isusu-systemd-tenant.')||realpathSync(dir)!==dir||!lstatSync(dir).isDirectory()||!/^\/opt\/hostedtoolcache\/node\/[0-9.]+\/x64\/bin\/node$/.test(node)||node!==process.execPath)throw Error('Disposable hosted CI fixture only');
for(const [n,slug,webPort,apiPort] of [[1,'qa-one',29461,29462],[2,'qa-two',29463,29464]]){
 const plan=renderWorkspaceServices({workspaceId:'00000000-0000-4000-8000-00000000000'+n,slug,hosting:'managed',releaseSha,webPort,apiPort});
 for(const [name,unit] of Object.entries(plan.units)){
  if(!unit.includes('/usr/bin/node '))throw Error('Unexpected service command');
  writeFileSync(join(dir,name),unit.replace('/usr/bin/node ',node+' '),{flag:'wx',mode:0o600});
 }
}
