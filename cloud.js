(function () {
  'use strict';
  const URL = 'https://anscydqtmowweaprupwc.supabase.co';
  const KEY = 'sb_publishable_rwD4t2xp1dfTbk-HT1nqSQ_kP3jVXCw';
  const MODULES = Array.from({length:8},(_,i)=>`stm32-chapters-v1-${2*i+1}-${Math.min(2*i+2,15)}`);
  const DOMAIN='accounts.stm32-review.example.com';
  const STORAGE='stm32-review-auth-v1';
  const records=new Map(), timers=new Map(), pending=new Map();
  let client=null, user=null, failure='', mounted=null, activeModule=null, resolving=false;
  const copy=x=>JSON.parse(JSON.stringify(x));
  const $=x=>document.getElementById(x);
  function get(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}}
  function put(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
  function empty(){return {revision:0,state:null,dirty:false,seq:0,conflict:null,error:''}}
  function cacheKey(k){return `${k}:account:${user.id}`}
  function stateValid(v){return !!v&&typeof v==='object'&&v.answers&&v.marks&&v.graded}
  function record(k){if(!records.has(k)){const old=user?get(cacheKey(k)):null;records.set(k,old&&typeof old.revision==='number'?{...empty(),...old}:empty())}return records.get(k)}
  function keep(k,r){records.set(k,r);if(user&&!put(cacheKey(k),r))r.error='本地缓存空间不足，请保持联网'}
  function notify(){if(mounted)paint();window.dispatchEvent(new Event('review-cloud-change'))}
  function name(){return (user?.user_metadata?.username||user?.email?.split('@')[0]||'用户').slice(0,40)}
  function withTimeout(p,ms=12000){return Promise.race([p,new Promise((_,reject)=>setTimeout(()=>reject(new Error('连接超时')),ms))])}
  async function sdk(){if(window.supabase?.createClient)return;let script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0';script.async=true;await withTimeout(new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(new Error('无法加载登录服务'));document.head.append(script)}),7500);if(!window.supabase?.createClient)throw new Error('登录服务不可用')}
  const ready=(async()=>{try{await sdk();client=window.supabase.createClient(URL,KEY,{auth:{storageKey:STORAGE,autoRefreshToken:true,persistSession:true,detectSessionInUrl:false}});const {data,error}=await withTimeout(client.auth.getSession());if(error)throw error;user=data.session?.user||null;client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'&&user){user=null;records.clear();location.reload()}else if(session?.user&&user&&session.user.id!==user.id){location.reload()}})}catch(e){failure=e.message||'云端连接失败'}return !!client})();
  function readLocal(k){if(!user)return get(k);return record(k).state}
  async function remote(k){const {data,error}=await withTimeout(client.from('stm32_progress').select('module_key,state,revision').eq('user_id',user.id).eq('module_key',k).maybeSingle());if(error)throw error;return data||{state:null,revision:0}}
  function absorb(k,row){let r=record(k);if(r.dirty){if(r.revision!==Number(row.revision)){r.conflict={state:row.state,revision:Number(row.revision)};r.error='另一个设备已更新，请选择保留哪个版本'}else{r.conflict=null;r.error=''}}else{r.state=row.state;r.revision=Number(row.revision);r.conflict=null;r.error=''}keep(k,r);return r}
  async function load(k){await ready;if(!user||!client)return readLocal(k);try{const row=await remote(k);let r=absorb(k,row);if(r.dirty&&!r.conflict)schedule(k,0)}catch(e){const r=record(k);r.error='云端读取失败：'+(e.message||'网络异常');keep(k,r)}notify();return readLocal(k)}
  async function loadAll(){await ready;if(!user||!client)return;try{const {data,error}=await withTimeout(client.from('stm32_progress').select('module_key,state,revision').eq('user_id',user.id));if(error)throw error;let rows=new Map(data.map(x=>[x.module_key,x]));for(const k of MODULES){let r=absorb(k,rows.get(k)||{state:null,revision:0});if(r.dirty&&!r.conflict)schedule(k,0)}}catch(e){for(const k of MODULES){const r=record(k);r.error='云端读取失败：'+(e.message||'网络异常');keep(k,r)}}notify()}
  function hasStudy(s){return stateValid(s)&&(Object.keys(s.answers).length>0||Object.keys(s.marks).some(k=>s.marks[k])||Object.keys(s.graded).length>0||!!s.attempt||s.history?.length>0)}
  function saveLocal(k,s){if(!user)return put(k,s);let r=record(k);if(!r.state&&!hasStudy(s))return true;if(r.state&&JSON.stringify(s)===JSON.stringify(r.state))return true;r.state=copy(s);r.seq++;r.dirty=true;keep(k,r);schedule(k);notify();return true}
  function schedule(k,delay=500){clearTimeout(timers.get(k));timers.set(k,setTimeout(()=>{timers.delete(k);sync(k)},delay))}
  async function sync(k){if(!user||!client)return;if(pending.has(k))return pending.get(k);const r=record(k);if(!r.dirty||r.conflict)return;const uid=user.id, seq=r.seq, revision=r.revision, state=copy(r.state);const job=(async()=>{try{const {data,error}=await withTimeout(client.rpc('stm32_save_progress',{p_module:k,p_state:state,p_expected_revision:revision}));if(error)throw error;if(!user||user.id!==uid)return;const cur=record(k);if(data===null){cur.conflict=null;const row=await remote(k);cur.conflict={state:row.state,revision:Number(row.revision)};cur.error='发现另一个设备的更新，尚未覆盖任何记录';keep(k,cur)}else{cur.revision=Number(data);cur.dirty=cur.seq!==seq;cur.error='';cur.conflict=null;keep(k,cur);if(cur.dirty)schedule(k,100)}}catch(e){if(user?.id===uid){let cur=record(k);cur.error='尚未同步：'+(e.message||'网络异常');keep(k,cur)}}finally{pending.delete(k);notify()}})();pending.set(k,job);return job}
  async function flush(){await ready;await Promise.all(MODULES.map(k=>sync(k)));notify()}
  function status(){if(!user)return failure?`游客模式 · ${failure}`:'游客模式 · 记录仅在本机';let arr=activeModule?[record(activeModule)]:MODULES.map(record);if(arr.some(r=>r.conflict))return '存在同步冲突 · 请处理';if(arr.some(r=>r.error))return arr.find(r=>r.error).error;if(arr.some(r=>r.dirty)||pending.size)return '正在同步 / 待同步';return '云端同步正常'}
  function conflictKeys(){return (activeModule?[activeModule]:MODULES).filter(k=>record(k).conflict)}
  function paint(){if(!mounted)return;const signed=user!==null;mounted.querySelector('[data-identity]').textContent=signed?name():'未登录';mounted.querySelector('[data-cloud-status]').textContent=status();mounted.querySelector('[data-signed]').hidden=!signed;mounted.querySelector('[data-guest]').hidden=signed;let c=mounted.querySelector('[data-conflict]'), keys=signed?conflictKeys():[];c.hidden=!signed||(!keys.length&&!resolving);mounted.querySelector('[data-conflict-count]').textContent=`${keys.length} 个模块存在同步冲突`;for(const b of c.querySelectorAll('button'))b.disabled=resolving||!keys.length;if(signed){const importBtn=mounted.querySelector('[data-import]');if(importBtn)importBtn.hidden=!MODULES.some(k=>stateValid(get(k))&&Object.keys(get(k).answers).length>0&&!record(k).state)}}
  function say(s){if(mounted)mounted.querySelector('[data-message]').textContent=s}
  async function authenticate(register){await ready;if(!client){say('登录服务暂不可用，请检查网络后刷新。');return}const u=mounted.querySelector('[name=review-user]').value.trim().toLowerCase(), p=mounted.querySelector('[name=review-password]').value;if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(u)){say('用户名须为 3–32 位英文、数字、下划线或连字符，且以英文或数字开头。');return}if(p.length<8||p.length>72){say('请输入 8–72 位密码。');return}say(register?'正在创建账号…':'正在登录…');const buttons=mounted.querySelectorAll('[data-auth-button]');buttons.forEach(b=>b.disabled=true);try{const {data,error}=await withTimeout(register?client.auth.signUp({email:u+'@'+DOMAIN,password:p,options:{data:{username:u}}}):client.auth.signInWithPassword({email:u+'@'+DOMAIN,password:p}),15000);if(error)throw error;if(!data.session){say('未获得登录会话，请检查后台是否已关闭邮件确认，或尝试登录。');return}location.replace('index.html')}catch(e){say(register?'注册失败：用户名可能已被使用、密码不符合要求或网络异常。 '+(e.message||''):'登录失败，请确认用户名和密码。 '+(e.message||''))}finally{buttons.forEach(b=>b.disabled=false)}}
  async function logout(){await flush();if(MODULES.some(k=>record(k).dirty)&&!confirm('还有未同步的本地记录。退出后记录仍保留在当前设备账号缓存中，重新登录可继续同步。确认退出？'))return;try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.replace('index.html')}catch(e){say('退出失败，请检查网络后再试。')}}
  async function importGuest(){if(!user||!confirm('将本机游客记录导入当前账号。只导入账号尚无记录的章节，不覆盖已有云端数据。继续？'))return;await loadAll();let count=0;for(const k of MODULES){const g=get(k),r=record(k);if(stateValid(g)&&Object.keys(g.answers).length>0&&!r.state&&!r.error){saveLocal(k,g);count++}}await flush();say(`已导入 ${count} 个练习模块；成功同步状态可在上方查看。游客记录仍保留。`);notify()}
  async function resolveConflicts(choice){
    if(!user||resolving||!['save','fetch'].includes(choice))return;
    const uid=user.id, keys=conflictKeys();
    if(!keys.length)return;
    resolving=true;paint();say(choice==='save'?'正在保存到云端…':'正在获取云端数据…');
    let done=0, errors=[];
    try{
      for(const k of keys){
        try{
          if(pending.has(k))await pending.get(k);
          const row=await remote(k);
          if(user?.id!==uid)throw new Error('账号已变更，请重新登录');
          const r=record(k), revision=Number(row.revision);
          if(!r.conflict)continue;
          const backup={local:copy(r.state),remote:copy(row.state),localRevision:r.revision,remoteRevision:revision};
          if(!put(`${cacheKey(k)}:backup:${Date.now()}`,backup))throw new Error('无法创建本机备份，未覆盖任何数据');
          clearTimeout(timers.get(k));timers.delete(k);
          r.revision=revision;r.conflict=null;r.error='';r.seq++;
          if(choice==='fetch'){r.state=copy(row.state);r.dirty=false;keep(k,r);}
          else{r.dirty=true;keep(k,r);await sync(k);}
          if(r.conflict||r.error||r.dirty)throw new Error(r.error||'数据再次发生变化，请重试');
          done++;
        }catch(e){errors.push(k.replace('stm32-chapters-v1-','第 ')+' 章：'+(e.message||'操作失败'))}
      }
      notify();
      if(errors.length)say(`已处理 ${done} 个模块；${errors.join('；')}`);
      else{say(choice==='save'?'已将本机记录保存到云端。':'已获取云端数据并更新本机记录。');if(activeModule&&done)location.reload();}
    }finally{resolving=false;notify()}
  }
  function mount(el,k=null){mounted=el;activeModule=k;let home=!k;el.innerHTML=`<div class="account-top"><div><strong data-identity>未登录</strong><span data-cloud-status class="account-status">正在连接…</span></div><div data-signed hidden class="account-actions"><button type="button" data-sync>同步</button>${home?'<button type="button" data-import hidden>导入游客记录</button>':''}<button type="button" data-logout>退出</button></div></div><div data-conflict class="conflict-box" hidden><strong data-conflict-count></strong><p class="account-help">保存到云端：以本机记录覆盖冲突模块的云端版本。获取数据：以云端记录替换本机版本。操作前会在本机备份两个版本。</p><div class="account-actions conflict-actions"><button type="button" data-save-cloud class="primary">保存到云端</button><button type="button" data-fetch-cloud>获取数据</button></div></div><div data-guest hidden>${home?'<form class="account-form"><label>用户名<input name="review-user" autocomplete="username" maxlength="32" placeholder="英文或数字用户名" required></label><label>密码<input name="review-password" type="password" autocomplete="current-password" minlength="8" maxlength="72" placeholder="至少8位密码" required></label><button type="submit" data-auth-button class="primary">登录</button><button type="button" data-register data-auth-button>注册</button></form><p class="account-help">无需邮箱。请妥善保存密码，暂不支持邮件找回密码。登录后可跨设备同步，游客记录不会自动上传。</p>':'<a class="account-link" href="index.html#account">登录或注册以同步学习记录</a>'}</div><p data-message role="status" class="account-help"></p>`;el.querySelector('form')?.addEventListener('submit',e=>{e.preventDefault();authenticate(false)});el.querySelector('[data-register]')?.addEventListener('click',()=>authenticate(true));el.querySelector('[data-sync]').addEventListener('click',async()=>{if(k)await load(k);else await loadAll();await flush();if(k&&!record(k).conflict&&!record(k).error)location.reload()});el.querySelector('[data-logout]').addEventListener('click',logout);el.querySelector('[data-save-cloud]').addEventListener('click',()=>resolveConflicts('save'));el.querySelector('[data-fetch-cloud]').addEventListener('click',()=>resolveConflicts('fetch'));el.querySelector('[data-import]')?.addEventListener('click',importGuest);paint()}
  window.addEventListener('online',()=>{if(user)flush()});
  window.addEventListener('pagehide',()=>{if(user)for(const k of MODULES)if(record(k).dirty&&!record(k).conflict)sync(k)});
  window.ReviewCloud={ready,load,loadAll,readLocal,saveLocal,mount,flush,isSignedIn:()=>!!user,status};
})();
