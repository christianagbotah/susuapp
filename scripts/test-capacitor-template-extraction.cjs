// Exercise the exact locked archive dependency resolved by Capacitor's CLI.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createRequire}=require('node:module');
async function main(){
 const manifest=require.resolve('@capacitor/cli/package.json');
 const root=path.dirname(manifest),load=createRequire(manifest),tar=load('tar');
 assert.equal(load('tar/package.json').version,'8.0.4');
 const find=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()&&e.name!=='node_modules'?find(path.join(dir,e.name)):e.isFile()&&e.name.endsWith('.tar.gz')?[path.join(dir,e.name)]:[]);
 const files=find(root);assert.deepEqual(files.map(f=>path.basename(f)).sort(),['android-template.tar.gz','capacitor-cordova-android-plugins.tar.gz','capacitor-cordova-ios-plugins.tar.gz','ios-pods-template.tar.gz','ios-spm-template.tar.gz']);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'isusu-capacitor-archive-test-'));
 try{for(const [i,file] of files.entries()){
  const cwd=path.join(tmp,String(i));fs.mkdirSync(cwd);
  await tar.extract({file,cwd});assert.ok(fs.readdirSync(cwd).length>0);
  console.log('Template extraction passed:',path.basename(file));
 }}finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
