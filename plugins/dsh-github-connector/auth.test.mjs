import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('./auth.mjs',import.meta.url));
const helper=fileURLToPath(new URL('./helper.mjs',import.meta.url));
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
const token='synthetic_fixture_123';

test('isolated GitHub profiles',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dsh-github-test-'));
  const original=process.env.HOME;process.env.HOME=tmp;
  t.after(()=>{process.env.HOME=original;assert.equal(path.dirname(tmp),os.tmpdir());assert.ok(path.basename(tmp).startsWith('dsh-github-test-'));fs.rmSync(tmp,{recursive:true,force:true})});
  const {profileEnv,listProfiles,storePath}=await import('./auth.mjs');
  const env={PATH:'/usr/local/bin:/usr/bin:/bin',HOME:tmp,GH_PAT:token,GH_TOKEN:'ambient_fixture'};
  function local(args,preload){
    const cmd=[process.execPath,...(preload?['--import',preload]:[]),cli,...args].map(quote).join(' ');
    return spawnSync('script',['-qefc',cmd,'/dev/null'],{env,input:'',encoding:'utf8'});
  }
  await t.test('rejects noninteractive setup and invalid names',()=>{
    const r=spawnSync(process.execPath,[cli,'pat','test'],{env,encoding:'utf8'});
    assert.equal(r.status,1);assert.match(r.stderr,/local interactive terminal/);
    assert.notEqual(local(['pat','../oops']).status,0);assert.deepEqual(listProfiles(),[]);
  });
  await t.test('encrypts PAT, preserves existing profiles and limits permissions',()=>{
    const r=local(['pat','work','--from-env']);assert.equal(r.status,0,r.stdout);assert.ok(!r.stdout.includes(token));
    assert.equal(local(['pat','work','--from-env']).status,1);
    assert.deepEqual(listProfiles(),[{id:'work',method:'pat',host:'github.com'}]);
    const p=path.join(storePath,'work','token');assert.ok(!fs.readFileSync(p).includes(token));
    for(const f of [p,path.join(storePath,'.key')]) assert.equal(fs.statSync(f).mode&0o777,0o600);
    assert.equal(fs.statSync(storePath).mode&0o777,0o700);
    const ge=profileEnv('work','gh');assert.equal(ge.GH_TOKEN,token);assert.equal(ge.GH_HOST,'github.com');assert.ok(!ge.GH_PAT);assert.equal(ge.GH_CONFIG_DIR,path.join(storePath,'work','gh'));
    assert.equal(profileEnv('work').GH_TOKEN,undefined);
  });
  await t.test('real Git helper serves only exact HTTPS GitHub credentials',()=>{
    const e=profileEnv('work');
    const fill=(protocol,host)=>spawnSync('git',['credential','fill'],{cwd:tmp,env:e,input:`protocol=${protocol}\nhost=${host}\n\n`,encoding:'utf8'});
    for(const [proto,host] of [['http','github.com'],['https','github.com.evil.example'],['https','github.com:443']]){
      const r=fill(proto,host);assert.notEqual(r.status,0);assert.ok(!r.stdout.includes(token));
    }
    const r=fill('https','github.com');assert.equal(r.status,0,r.stderr);assert.ok(r.stdout.includes(`password=${token}`));
    const f=spawnSync('git',['ls-remote','file:///tmp/absent'],{cwd:tmp,env:e,encoding:'utf8'});assert.match(f.stderr,/not allowed/);
  });
  await t.test('SSH setup creates restricted identity and recognizes pinned host key',()=>{
    const r=local(['ssh','deploy']);assert.equal(r.status,0,r.stdout);assert.match(listProfiles()[0].publicKey,/^ssh-ed25519 /);
    const hostFile=path.join(storePath,'deploy','known_hosts');const fp=spawnSync('ssh-keygen',['-lf',hostFile],{encoding:'utf8'});assert.match(fp.stdout,/SHA256:\+DiY3wvvV6TuJJhbpZisF\/zLDA0zPMSvHdkr4UvCOqU/);
    const e=profileEnv('deploy');assert.equal(e.GIT_ALLOW_PROTOCOL,'ssh');assert.equal(e.SSH_AUTH_SOCK,undefined);assert.throws(()=>profileEnv('deploy','gh'));
    for(const args of [['git@other.example',"git-upload-pack 'a/b.git'"],['-o','ProxyCommand=oops','git@github.com',"git-upload-pack 'a/b'"],['git@github.com','unexpected command']]){
      const bad=spawnSync(process.execPath,[helper,'ssh',...args],{env:e,encoding:'utf8'});assert.equal(bad.status,1);assert.match(bad.stderr,/refused/);
    }
  });
  await t.test('gh login uses a private, temporary config and never inherits tokens',()=>{
    const mock=path.join(tmp,'mock-gh.mjs'),marker=path.join(tmp,'marker');
    fs.writeFileSync(mock,`import cp from 'node:child_process';import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';const real=cp.spawnSync;cp.spawnSync=(cmd,args,o)=>{if(cmd!=='gh')return real(cmd,args,o);if(o.env.GH_TOKEN||o.env.GH_PAT||!o.env.GH_CONFIG_DIR.startsWith('/dev/shm/.setup-')||(fs.statSync(o.env.GH_CONFIG_DIR).mode&511)!==448)throw Error('Isolation failed');if(args[1]==='login'&&args.includes('--web')&&args.includes('--insecure-storage')){fs.writeFileSync(${JSON.stringify(marker)},o.env.GH_CONFIG_DIR);return {status:0}}if(args[1]==='token')return {status:0,stdout:'fixture_gh_login'};throw Error('Unexpected arguments');};syncBuiltinESMExports();`);
    const r=local(['gh','personal'],mock);assert.equal(r.status,0,r.stdout);assert.ok(!r.stdout.includes('fixture_gh_login'));assert.equal(fs.existsSync(fs.readFileSync(marker,'utf8')),false);assert.equal(profileEnv('personal','gh').GH_TOKEN,'fixture_gh_login');
  });
  await t.test('default local prompt hides input and ignores inherited GH_PAT',async()=>{
    const child=spawn('script',['-qefc',[process.execPath,cli,'pat','typed'].map(quote).join(' '),'/dev/null'],{env,timeout:6000});
    const typed='typed_fixture_876';let output='',sent=false;
    child.stdout.on('data',data=>{output+=data;if(!sent&&output.includes('GitHub PAT (hidden):')){sent=true;child.stdin.end(typed+'\r')}});
    const status=await new Promise((resolve,reject)=>{child.on('close',resolve);child.on('error',reject)});
    assert.equal(status,0,output);assert.ok(sent);assert.ok(!output.includes(typed));assert.equal(profileEnv('typed','gh').GH_TOKEN,typed);
  });
  await t.test('refuses tampered ciphertext and weak key permissions',()=>{
    const p=path.join(storePath,'work','token'),b=fs.readFileSync(p);b[b.length-1]^=1;fs.writeFileSync(p,b);assert.throws(()=>profileEnv('work','gh'));
    fs.chmodSync(path.join(storePath,'.key'),0o644);assert.throws(()=>profileEnv('personal','gh'),/Unsafe/);
  });
});
