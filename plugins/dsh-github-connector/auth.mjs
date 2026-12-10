#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const setupPath = fileURLToPath(import.meta.url);
const helper = fileURLToPath(new URL('./helper.mjs', import.meta.url));
const host = 'github.com';
const ids = /^[a-z0-9][a-z0-9_-]{0,47}$/;
export const profileIdPattern = ids;
const methods = ['pat','gh','ssh'];
const home = os.homedir();
const dsh = path.join(home,'.dsh');
export const storePath = path.join(dsh,'github-connector');
const trustedPath = '/usr/local/bin:/usr/bin:/bin';
const base = () => ({PATH:trustedPath, HOME:home, LANG:'C.UTF-8'});
const sh = s => "'"+s.replaceAll("'", "'\\''")+"'";
const fail = msg => {throw new Error(msg)};
function directory(p, create=false, privateOnly=true) {
  if(create) {try {fs.mkdirSync(p,{mode:0o700})} catch(e){if(e.code!=='EEXIST') throw e}}
  const s=fs.lstatSync(p);
  if(!s.isDirectory() || s.uid!==process.getuid() || (s.mode & (privateOnly?0o077:0o022))) fail(`Unsafe directory permissions: ${p}`);
}
function root(create=false){directory(dsh,create,false);directory(storePath,create)}
function read(p){
  const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try {const s=fs.fstatSync(fd);if(!s.isFile() || s.uid!==process.getuid() || s.mode&0o077 || s.size>16384) fail(`Unsafe profile file: ${p}`);return fs.readFileSync(fd)} finally {fs.closeSync(fd)}
}
function write(p,data){fs.writeFileSync(p,data,{flag:'wx',mode:0o600})}
function dir(id){if(typeof id!=='string'||!ids.test(id)) fail('Use a lowercase profile name, up to 48 characters.');return path.join(storePath,id)}
function info(id){
  const p=dir(id);directory(p);const method=read(path.join(p,'method')).toString();
  if(!methods.includes(method)) fail('Invalid profile method.');
  const profile={id,method,host};
  if(method==='ssh'){
    const pub=read(path.join(p,'identity.pub')).toString().trim();
    if(!/^ssh-ed25519 [A-Za-z0-9+/=]+ dsh-github-connector$/.test(pub)) fail('Invalid SSH public key.');
    profile.publicKey=pub;
  }
  const loginFile=path.join(p,'login');
  if(fs.existsSync(loginFile)){const l=read(loginFile).toString();if(/^[A-Za-z\d-]{1,39}$/.test(l))profile.login=l}
  return profile;
}
export function listProfiles(){
  try {root()} catch(e){if(e.code==='ENOENT') return [];throw e}
  return fs.readdirSync(storePath,{withFileTypes:true}).filter(e=>e.isDirectory()&&ids.test(e.name)).map(e=>e.name).sort().map(info);
}
function key(create=false){
  const p=path.join(storePath,'.key');
  if(create&&!fs.existsSync(p)){try {write(p,crypto.randomBytes(32))}catch(e){if(e.code!=='EEXIST') throw e}}
  const k=read(p);if(k.length!==32) fail('Invalid local wrapping key.');return k;
}
function checkToken(token){if(typeof token!=='string'||!/^[-A-Za-z0-9._]{8,4096}$/.test(token))fail('Invalid GitHub token.');return token}
function storeToken(p,token,id,method){
  checkToken(token);const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key(true),iv);
  c.setAAD(Buffer.from(`${host}:${method}:${id}`));
  const data=Buffer.concat([c.update(token,'utf8'),c.final()]);write(path.join(p,'token'),Buffer.concat([iv,c.getAuthTag(),data]));
}
export function profileToken(id){
  root();const {method}=info(id);if(method==='ssh')fail('SSH profiles do not contain a token.');
  const b=read(path.join(dir(id),'token')),c=crypto.createDecipheriv('aes-256-gcm',key(),b.subarray(0,12));
  c.setAuthTag(b.subarray(12,28));c.setAAD(Buffer.from(`${host}:${method}:${id}`));
  return checkToken(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString());
}
export function profileEnv(id,command='git'){
  root();const {method}=info(id),p=dir(id);if(!['git','gh'].includes(command))fail('Unsupported command.');
  const env={...base(), DSH_GITHUB_PROFILE:id, GIT_TERMINAL_PROMPT:'0',GIT_ASKPASS:'/bin/false',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_ALLOW_PROTOCOL:method==='ssh'?'ssh':'https',GH_CONFIG_DIR:path.join(p,'gh'),GH_HOST:host,GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1',GH_PAGER:'cat'};
  // Keep Git from consulting the user's .netrc. Only the helper needs the real home directory.
  env.HOME = path.join(p,'gh');
  const launch='env HOME='+sh(home)+' '+[process.execPath,helper].map(sh).join(' ');
  const cfg=[['credential.helper',''],['credential.interactive','false'],['http.followRedirects','false'],['core.hooksPath','/dev/null']];
  if(method==='ssh'){env.GIT_SSH_VARIANT='ssh';env.GIT_SSH_COMMAND=launch+' ssh'}
  else {cfg.push(['credential.helper','!'+launch+' credential']);env.GIT_SSH_COMMAND='/bin/false'}
  env.GIT_CONFIG_COUNT=String(cfg.length);cfg.forEach(([k,v],i)=>{env[`GIT_CONFIG_KEY_${i}`]=k;env[`GIT_CONFIG_VALUE_${i}`]=v});
  if(command==='gh'){if(method==='ssh')fail('GitHub CLI needs a PAT or gh login profile.');env.GH_TOKEN=profileToken(id)}
  return env;
}
const pinned='github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl\n';
function run(cmd,args,opts){const r=spawnSync(cmd,args,{cwd:'/',env:base(),...opts});if(r.error||r.status!==0)fail(`${cmd} failed. Check that the program is installed and retry.`);return r.stdout}
async function hiddenToken(fromEnv){
  if(fromEnv){if(!process.env.GH_PAT)fail('Set GH_PAT in this local terminal before using --from-env.');return checkToken(process.env.GH_PAT)}
  const tty=process.stdin;tty.setRawMode(true);process.stderr.write('GitHub PAT (hidden): ');tty.resume();
  try{return await new Promise((resolve,reject)=>{
    let t='';function finish(err){tty.off('data',onData);err?reject(new Error(err)):resolve(t)}
    function onData(chunk){for(const b of chunk){if(b===3||b===4)return finish('Canceled.');if(b===13||b===10)return finish();if(b===127||b===8)t=t.slice(0,-1);else if(b<32||b>126||t.length>=4096)return finish('Invalid PAT input.');else t+=String.fromCharCode(b)}}tty.on('data',onData);
  })} finally {tty.setRawMode(false);tty.pause();process.stderr.write('\n')}
}
function cleanStage(p,parent){if(path.dirname(p)!==parent||!path.basename(p).startsWith('.setup-'))fail('Invalid temporary directory.');fs.rmSync(p,{recursive:true,force:true})}
const coded=(code,msg)=>Object.assign(new Error(msg),{code});
// In-process profile creation for the browser route. Unlike the CLI it changes no process umask.
function createProfile(id,method,fill,login){
  const target=dir(id);root(true);
  if(fs.existsSync(target))throw coded('exists','A profile with this name already exists.');
  const p=fs.mkdtempSync(path.join(storePath,'.setup-'));
  try{
    fill(p);
    if(login)write(path.join(p,'login'),login);
    directory(path.join(p,'gh'),true);write(path.join(p,'method'),method);
    if(fs.existsSync(target))throw coded('exists','A profile with this name already exists.');
    fs.renameSync(p,target);
  }finally {cleanStage(p,storePath)}
  return info(id);
}
export async function verifyToken(token,fetchImpl=fetch){
  checkToken(token);
  let r;try{r=await fetchImpl('https://api.github.com/user',{headers:{authorization:`Bearer ${token}`,accept:'application/vnd.github+json','user-agent':'dsh-github-connector','x-github-api-version':'2022-11-28'},signal:AbortSignal.timeout(15000)})}catch{throw coded('github','The DSH host could not reach GitHub.')}
  if(r.status===401||r.status===403)throw coded('bad-token','GitHub rejected this token.');
  if(!r.ok)throw coded('github','GitHub did not answer the token check.');
  const user=await r.json().catch(()=>null);
  return typeof user?.login==='string'&&/^[A-Za-z\d-]{1,39}$/.test(user.login)?user.login:undefined;
}
export async function createPatProfile(id,token,fetchImpl=fetch,method='pat'){
  dir(id);const login=await verifyToken(token,fetchImpl);
  return createProfile(id,method,p=>storeToken(p,token,id,method),login);
}
export function createSshProfile(id){
  return createProfile(id,'ssh',p=>{
    run('ssh-keygen',['-q','-t','ed25519','-N','','-C','dsh-github-connector','-f',path.join(p,'identity')],{stdio:['ignore','ignore','ignore']});
    fs.chmodSync(path.join(p,'identity.pub'),0o600);write(path.join(p,'known_hosts'),pinned)});
}
export function removeProfile(id){
  const target=dir(id);root();let s;
  try{s=fs.lstatSync(target)}catch(e){if(e.code==='ENOENT')throw coded('not-found','Profile not found.');throw e}
  if(!s.isDirectory()||s.isSymbolicLink()||path.dirname(target)!==storePath)throw coded('bad-request','Refusing to remove this directory.');
  fs.rmSync(target,{recursive:true,force:true});
}
function ghToken(){
  // gh can fall back to plaintext. Keep that file in process-private tmpfs, never the default gh configuration.
  const parent='/dev/shm';if(fs.statfsSync(parent).type!==0x01021994)fail('gh login requires a tmpfs at /dev/shm.');
  const tmp=fs.mkdtempSync(path.join(parent,'.setup-'));
  try {const env={...base(),HOME:tmp,GH_CONFIG_DIR:tmp,GH_NO_UPDATE_NOTIFIER:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'};
    run('gh',['auth','login','--hostname',host,'--git-protocol','https','--web','--insecure-storage'],{env,stdio:'inherit'});
    return checkToken(run('gh',['auth','token','--hostname',host],{env,stdio:['ignore','pipe','ignore'],encoding:'utf8',maxBuffer:8192}).trim());
  }finally{cleanStage(tmp,parent)}
}
async function setup(method,id,fromEnv=false){
  const target=dir(id);if(!process.stdin.isTTY||!process.stderr.isTTY)fail('Run setup in a trusted local interactive terminal, not chat.');
  process.umask(0o077);root(true);if(fs.existsSync(target))fail('Profile already exists. Choose another name.');
  const p=fs.mkdtempSync(path.join(storePath,'.setup-'));
  try{
    if(method==='ssh'){run('ssh-keygen',['-q','-t','ed25519','-N','','-C','dsh-github-connector','-f',path.join(p,'identity')],{stdio:['ignore','ignore','ignore']});fs.chmodSync(path.join(p,'identity.pub'),0o600);write(path.join(p,'known_hosts'),pinned)}
    else {
      if(method==='gh')console.error('Authorize only at https://github.com/login/device. Do not share the code.');
      storeToken(p,method==='gh'?ghToken():await hiddenToken(fromEnv),id,method);
    }
    directory(path.join(p,'gh'),true);write(path.join(p,'method'),method);
    if(fs.existsSync(target))fail('Profile already exists.');fs.renameSync(p,target);
  }finally {cleanStage(p,storePath)}
  console.log(JSON.stringify(info(id),null,2));
  if(method==='ssh')console.error('Copy the publicKey above. Add it as an authentication key at https://github.com/settings/ssh/new. Never upload the private key.');
}
if(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1])===fs.realpathSync(setupPath)){
  const [method,id,...rest]=process.argv.slice(2);
  try{if(method==='list'&&id===undefined)console.log(JSON.stringify(listProfiles(),null,2));
    else if(methods.includes(method)&&id&&(!rest.length||(method==='pat'&&rest.length===1&&rest[0]==='--from-env')))await setup(method,id,rest.length===1);
    else fail('Usage: dsh-github-profile list | pat NAME [--from-env] | ssh NAME | gh NAME');
  }catch(e){console.error(e.message);process.exitCode=1}
}

