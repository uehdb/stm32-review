(async function(){
'use strict';
const $=x=>document.getElementById(x),R=ReviewRecords,E=R.esc,N=R.norm;
const modules=Array.from({length:8},(_,i)=>({key:'stm32-chapters-v1-'+(2*i+1)+'-'+Math.min(2*i+2,15),file:'STM32_'+String(2*i+1).padStart(2,'0')+(i===7?'':'-'+String(2*i+2).padStart(2,'0'))+'.html'}));
const titles=['ARM Cortex-M3 嵌入式系统','STM32 开发板硬件系统','MDK 软件与工程模板创建','GPIO','LED流水灯与 SysTick','按键与蜂鸣器','数码管动态显示','中断系统','定时器与 PWM','USART','SPI 与 OLED','ADC','DMA','I²C 与 EEPROM','RTC 与 BKP'];
$('chapter').innerHTML='<option value="all">全部章节</option>'+titles.map((t,i)=>'<option value="'+(i+1)+'">第 '+(i+1)+' 章 '+E(t)+'</option>').join('');
let rows=[],page=0,serial=0,loaded=false,failed=0;
const cached=new Map();
async function getBank(m){
 if(cached.has(m.file))return cached.get(m.file);
 const p=(async()=>{const reply=await fetch(m.file,{cache:'no-cache'});if(!reply.ok)throw Error('题库获取失败');
  let src=await reply.text(),pack=src.match(/atob\("([A-Za-z0-9+/=]+)"\)/),am=src.match(/const aliases=(\{[^\r\n]*\});/);
  if(!pack||!am)throw Error('题库格式不兼容');
  let bank=await new Response(new Blob([Uint8Array.from(atob(pack[1]),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  return {bank,aliases:JSON.parse(am[1])};
 })();cached.set(m.file,p);try{return await p}catch(e){cached.delete(m.file);throw e}
}
const hasOld=s=>s&&Object.values(s.graded||{}).some(g=>g?.right===false&&N(g.answer)!=='');
async function refresh(){
 const token=++serial;
 if(!loaded)$('statusMessage').textContent='正在读取各章节错题记录…';
 let results=await Promise.all(modules.map(async m=>{
   let s=ReviewCloud.readLocal(m.key);if(!s||(!Object.keys(s.wrongBook||{}).length&&!hasOld(s)))return [];
   try{let {bank,aliases}=await getBank(m),records=R.prepare(JSON.parse(JSON.stringify(s)),bank,aliases).wrongBook,map=Object.fromEntries(bank.map(q=>[q.id,q]));
     return Object.entries(records).filter(([id])=>map[id]).map(([id,record])=>({q:map[id],record,file:m.file,key:m.key}));
   }catch(e){return null}
 }));
 if(token!==serial)return;
 failed=results.filter(a=>a===null).length;rows=results.flatMap(a=>a||[]);loaded=true;draw();
}
function activeRows(){let ch=$('chapter').value,st=$('status').value,ty=$('type').value,query=N($('search').value);
 return rows.filter(({q,record:r})=>(st==='all'||st==='pending'&&r.pending||st==='fixed'&&!r.pending)&&(ch==='all'||String(q.c)===ch)&&(ty==='all'||String(q.t)===ty)&&(!query||N([q.id,q.q,q.topic||''].join(' ')).includes(query))).sort((a,b)=>String(b.record.lastWrongAt||'').localeCompare(String(a.record.lastWrongAt||''))||b.record.count-a.record.count||a.q.c-b.q.c||a.q.id.localeCompare(b.q.id));
}
function time(x){if(!x)return '旧版记录，时间未知';let d=new Date(x);return isNaN(d.getTime())?'时间未知':d.toLocaleString('zh-CN')}
function card(item){let {q,record:r,file}=item;
 return '<article class="wb-card"><div class="wb-card-header"><span class="wb-badge '+(r.pending?'pending':'')+'">'+(r.pending?'待复习':'已纠正')+'</span><span>第 '+q.c+' 章</span><span>'+E(q.id)+'</span><span>'+['单选','判断','填空'][q.t]+'</span><span>'+E(q.scope||'')+'</span></div><h3>'+E(q.q)+'</h3><p class="muted">答错 '+Number(r.count)+' 次'+(r.legacy?'（旧版至少）':'')+' · 最近错答：'+E(time(r.lastWrongAt))+'</p>'+(r.correctedAt?'<p class="muted">最近纠正：'+E(time(r.correctedAt))+'</p>':'')+'<details><summary>查看上次错误答案与正确答案</summary><p>错误答案：'+E(r.lastWrongText||'旧版答案不可可靠还原')+'</p><p>参考答案：<strong>'+E(R.answerText(q,q.k))+'</strong></p><p>'+E(q.note||'见本章知识点。')+'</p></details><div class="actions"><a href="notes.html#c'+q.c+'">复习知识点</a><a class="button" href="'+E(file)+'?review='+encodeURIComponent(q.id)+'&ch='+q.c+'">重做这道题</a></div></article>';
}
function draw(){
 const pending=rows.filter(x=>x.record.pending).length;$('pendingCount').textContent=String(pending);$('fixedCount').textContent=String(rows.length-pending);$('mistakeCount').textContent=String(rows.reduce((n,x)=>n+(Number(x.record.count)||1),0));
 let active=activeRows(),max=Math.max(1,Math.ceil(active.length/20));page=Math.max(0,Math.min(page,max-1));
 $('statusMessage').textContent='当前显示 '+active.length+' 道错题'+(failed?'；'+failed+' 个章节模块的题库未能加载，请刷新重试。':'。');
 let target=active.find(x=>x.record.pending)||active[0];
 $('review-actions').innerHTML=target&&active.some(x=>x.record.pending)?'<a class="button" href="'+E(target.file)+'?review=1'+($('chapter').value==='all'?'':'&ch='+encodeURIComponent($('chapter').value))+'">重练当前章节待复习错题</a>':'';
 $('book-list').innerHTML=active.length?active.slice(page*20,page*20+20).map(card).join(''):'<section class="wb-empty"><h2>'+($('status').value==='pending'?'暂无待复习错题':'当前没有匹配记录')+'</h2><p>答错的题会自动出现在这里。</p><a class="button" href="index.html">开始练习</a></section>';
 $('pages').textContent=(page+1)+' / '+max+' 页';$('previous').disabled=page===0;$('next').disabled=page>=max-1;
}
for(let id of ['status','chapter','type'])$(id).onchange=()=>{page=0;if(loaded)draw()};
$('search').oninput=()=>{page=0;if(loaded)draw()};$('previous').onclick=()=>{page--;draw()};$('next').onclick=()=>{page++;draw()};
await ReviewCloud.ready;ReviewCloud.mount($('account'));await ReviewCloud.loadAll();await refresh();
window.addEventListener('review-cloud-change',refresh);window.addEventListener('storage',refresh);window.addEventListener('pageshow',async e=>{if(e.persisted){await ReviewCloud.loadAll();await refresh()}});
})().catch(e=>{document.getElementById('statusMessage').textContent='错题本读取失败，请刷新后再试。'+e.message});