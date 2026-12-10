import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {profileToken, listProfiles, storePath} from './auth.mjs';

const id=process.env.DSH_GITHUB_PROFILE;
function credential(op){
  if(op!=='get')return;
  const buf=Buffer.alloc(16385);let n=0;
  while(n<buf.length){const count=fs.readSync(0,buf,n,buf.length-n,null);if(!count)break;n+=count}
  if(n===buf.length)throw Error();
  const fields=new Map();
  for(const line of buf.subarray(0,n).toString().split('\n')){
    if(!line)break;const split=line.indexOf('=');if(split<1)throw Error();
    const k=line.slice(0,split);if(k!=='protocol'&&k!=='host')continue;
    if(fields.has(k))throw Error();fields.set(k,line.slice(split+1));
  }
  if(fields.get('protocol')==='https'&&fields.get('host')==='github.com'){
    process.stdout.write(`username=x-access-token\npassword=${profileToken(id)}\n\n`);
  }
}
function ssh(args){
  const profile=listProfiles().find(p=>p.id===id);
  if(profile?.method!=='ssh')throw Error();
  // Git may request protocol v2. Do not pass client-selected SSH options through.
  while(args.length>=2){if((args[0]==='-o'&&args[1]==='SendEnv=GIT_PROTOCOL')||(args[0]==='-p'&&args[1]==='22'))args.splice(0,2);else break}
  if(args.length!==2||args[0]!=='git@github.com'||!/^git-(?:upload|receive)-pack '\/?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+'$/.test(args[1]))throw Error();
  const p=path.join(storePath,id), key=path.join(p,'identity'), known=path.join(p,'known_hosts');
  for(const f of [key,known]){const s=fs.lstatSync(f);if(!s.isFile()||s.uid!==process.getuid()||(s.mode & 0o077))throw Error()}
  const options=['-F','/dev/null','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','IdentityAgent=none','-o','ForwardAgent=no','-o','HostKeyAlgorithms=ssh-ed25519','-o','StrictHostKeyChecking=yes','-o',`UserKnownHostsFile="${known.replaceAll('\\','\\\\').replaceAll('"','\\"')}"`,'-o','GlobalKnownHostsFile=/dev/null','-o','SendEnv=GIT_PROTOCOL','-i',key,'--',...args];
  const r=spawnSync('/usr/bin/ssh',options,{cwd:'/',stdio:'inherit',env:{PATH:'/usr/bin:/bin',GIT_PROTOCOL:'version=2'}});process.exitCode=r.status??1;
}
try{
  const [mode,...args]=process.argv.slice(2);
  if(mode==='credential'&&args.length===1)credential(args[0]);
  else if(mode==='ssh')ssh(args);
  else throw Error();
}catch{console.error('GitHub profile helper refused the request.');process.exitCode=1}
