(function(root){
'use strict';
const R=root.ReviewRecords,$=id=>document.getElementById(id),E=R.esc,N=R.norm,letters='ABCDE';
function shuffled(q){let a=Object.entries(q.o||{});if(q.t===1||q.orderSensitive)return a;let s=2166136261;for(const ch of q.id)s=Math.imul(s^ch.charCodeAt(0),16777619)>>>0;for(let i=a.length-1;i>0;i--){s=(Math.imul(s,1664525)+1013904223)>>>0;let j=s%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
async function start({bank,chapters,key,aliases,focusIds,focusTitle}){
  await ReviewCloud.ready;await ReviewCloud.load(key);ReviewCloud.mount($('account'),key);
  const old=ReviewCloud.readLocal(key);
  // Work on an independent clone: never mutate ReviewCloud's cached state before saveLocal.
  let state=R.prepare(old?JSON.parse(JSON.stringify(old)):null,bank,aliases);
  const byId=Object.fromEntries(bank.map(q=>[q.id,q]));
  const focus=Array.isArray(focusIds)?[...new Set(focusIds)].filter(id=>byId[id]&&byId[id].pptCovered===true&&!byId[id].skip&&!byId[id].issue):null;
  const focusSet=focus?new Set(focus):null;
  if(!['arm','ppt','other','issues'].includes(state.scope))state.scope='arm';
  if(!['all','unanswered','marked','wrong'].includes(state.filter))state.filter='all';
  if(!['all','0','1','2'].includes(state.type))state.type='all';
  if(state.chapter!=='all'&&!chapters.some(x=>String(x.c)===String(state.chapter)))state.chapter='all';
  let ids=[],pos=0,redoSet=new Set(),reviewMode=false,completed=false,storageOK=true;
  const active=()=>byId[ids[pos]],hasGrade=q=>!!state.graded[q.id]&&(q.skip||N(state.graded[q.id].answer)!==''),gFor=q=>redoSet.has(q.id)||!hasGrade(q)?null:state.graded[q.id];
  function save(){
    try{storageOK=ReviewCloud.saveLocal(key,state)!==false}catch(e){storageOK=false}
    $('save').textContent=storageOK?'答题记录已保存；登录后可云端同步。':'保存失败，请检查浏览器存储或网络状态。';
  }
  function matches(q){
    if(focusSet)return focusSet.has(q.id);
    let search=N(state.search);
    return (state.chapter==='all'||String(q.c)===String(state.chapter))&&(state.type==='all'||String(q.t)===state.type)&&
      (state.scope==='arm'&&q.scope==='ARM网上题'||state.scope==='ppt'&&q.scope==='AI生成题'||state.scope==='other'&&q.scope==='其他'||state.scope==='issues'&&q.issue)&&
      (!search||N([q.id,q.q,q.topic,...Object.values(q.o||{}),...(q.sources||[])].join(' ')).includes(search));
  }
  function filtered(){if(focus)return focus.map(id=>byId[id]);return bank.filter(matches).filter(q=>state.filter==='all'||state.filter==='unanswered'&&!hasGrade(q)||state.filter==='marked'&&state.marks[q.id]||state.filter==='wrong'&&state.wrongBook[q.id]?.pending)}
  function setList({initial=false,allRedo=false,target=null,review=false,chapter=null}={}){
    reviewMode=review;completed=false;redoSet=new Set();
    if(review){
      ids=bank.filter(q=>!q.skip&&state.wrongBook[q.id]?.pending&&(!chapter||q.c===Number(chapter))).map(q=>q.id);
      if(target&&byId[target]&&!ids.includes(target))ids.unshift(target);
      redoSet=new Set(ids);pos=Math.max(0,ids.indexOf(target));
    }else{
      ids=filtered().map(q=>q.id);
      if(allRedo||(!focus&&state.filter==='wrong'))redoSet=new Set(ids);
      let proposed=initial&&!focus?ids.indexOf(state.cursor):-1;
      pos=proposed>=0?proposed:initial&&(focus||state.filter==='all')?Math.max(0,ids.findIndex(id=>!hasGrade(byId[id]))):0;
    }
    pos=Math.max(0,Math.min(pos,Math.max(0,ids.length-1)));render();
  }
  function stats(){
    const set=reviewMode?ids.map(id=>byId[id]).filter(Boolean):bank.filter(matches);
    let attempted=set.filter(q=>hasGrade(q)&&!q.skip),correct=attempted.filter(q=>state.graded[q.id].right).length;
    let pending=Object.values(state.wrongBook).filter(x=>x.pending).length;
    $('info').textContent=(reviewMode?'错题重练 · ':focus?'考点练习 · ':'')+'范围 '+set.length+' 题 · 已判 '+attempted.length+' · 正确 '+correct+' · 错误 '+(attempted.length-correct);
    $('progress').style.width=(set.length?attempted.length/set.length*100:0)+'%';
    $('wrongcount').textContent=String(pending);
    $('pinfo').textContent=ids.length?(completed?'本组结束':(pos+1)+' / '+ids.length+' 题'):'0 / 0 题';
    $('prev').disabled=!ids.length||pos===0;
    $('next').disabled=!ids.length||completed;
    $('next').textContent=completed?'本组结束':pos===ids.length-1?'完成本组':active()&&gFor(active())?'下一题 →':'跳过 / 下一题 →';
    $('goto').max=ids.length||1;$('goto').value=pos+1;$('jump').disabled=!ids.length;
    $('mode-note').hidden=!reviewMode;
  }
  function history(){
    const rows=Array.isArray(state.history)?state.history:[];
    $('history').innerHTML=rows.length?'<details class="panel"><summary>此前整组交卷记录（'+rows.length+' 次）</summary><div class="legacy-history">'+rows.slice(0,15).map(x=>'<p><span>'+E(new Date(x.time).toLocaleString('zh-CN'))+'</span>　'+Number(x.score)+' / '+Number(x.total)+'</p>').join('')+'</div></details>':'';
    const tr=state.practiceStats||{},total=Number(tr.total)||0,correct=Number(tr.correct)||0;
    $('session-stats').textContent='逐题累计 '+total+' 次检测 · 正确 '+correct+' 次'+(total?' · '+Math.round(100*correct/total)+'%':'');
  }
  function feedback(q,g){
    if(!g)return '';
    let rec=state.wrongBook[q.id],status=q.skip?'参考说明（不计分）':g.right?(rec&&!rec.pending?'答对 · 已纠正':'答对'):(N(g.answer)===''?'此前未作答':'答错 · 已收录错题本');
    return '<div class="explain" id="feedback" role="status"><b class="'+(g.right?'good':'bad')+'">'+E(status)+'</b><p><strong>参考答案：</strong>'+E(R.answerText(q,q.k))+'</p><p>'+E(q.note||('知识点见第 '+q.c+' 章。'))+'</p><p><a href="notes.html#c'+q.c+'">对应知识点：第 '+q.c+' 章 '+E(q.topic||'相关知识')+'</a>'+(q.ppt_page?' · 课件参考 '+E(String(q.ppt_page).startsWith('第')?q.ppt_page:'第 '+q.c+' 章第 '+q.ppt_page+' 页'):'')+'</p>'+(q.scope_basis?'<p class="sub">范围核对：'+E(q.scope_basis)+'</p>':'')+'<small>来源：'+E((q.sources||[]).join(' / '))+'</small>'+(q.raw?'<details><summary>查看修订前题干与选项</summary><p>'+E(q.raw[0])+'</p><p>'+E(Object.entries(q.raw[1]||{}).map(([k,v])=>k+' '+v).join('；'))+'</p></details>':'')+'</div>';
  }
  function draw(q){
    let g=gFor(q),given=g?g.answer||'':'',opts=shuffled(q),controls='';
    if(q.t===2){
      controls='<form id="fillform" class="answer-form"><input id="fillanswer" class="field" aria-label="填空答案" placeholder="输入答案（多空用分号隔开）" maxlength="300" autocomplete="off" '+(g?'disabled':'')+' value="'+E(given)+'"><button id="check-fill" class="primary" type="submit" '+(g?'disabled':'')+'>检查答案</button></form>';
    }else{
      controls=opts.map(([k,v],i)=>{
        let cls='opt '+(given===k?'selected ':'')+(g?(q.k===k?'right':given===k?'wrong':''):'');
        return '<button type="button" class="'+cls+'" data-choice="'+E(k)+'" '+(g?'disabled':'')+'><span class="choice-letter">'+(q.t===1?'':letters[i])+'</span><span>'+E(v)+'</span></button>';
      }).join('');
    }
    if(q.skip&&!g)controls='<button id="skip-show" class="primary">查看参考说明</button>';
    let rec=state.wrongBook[q.id],tag=rec?(rec.pending?'待复习':'已纠正'):'';
    return '<article class="panel focus-question" id="card-'+E(q.id)+'"><div class="row"><span class="qn">'+E(q.id+' · '+['单选','判断','填空'][q.t])+'</span><span class="tag">第 '+q.c+' 章</span><span class="tag">'+E(q.scope)+'</span>'+(q.issue?'<span class="tag orange">瑕疵题2.0</span>':'')+(tag?'<span class="tag '+(rec.pending?'orange':'')+'">'+tag+(rec.count?' · 错 '+Number(rec.count)+' 次':'')+'</span>':'')+'<span class="sp"></span><button id="flag" type="button" class="'+(state.marks[q.id]?'mark':'')+'">'+(state.marks[q.id]?'★ 已标记':'☆ 标记')+'</button></div><div class="qtext">'+E(q.q)+'</div><p class="sub">'+(g?'已检测，可阅读解析或重做。':q.t===2?'输入后按 Enter 或点击检查答案。':'点击选项后立即判分。')+'</p>'+controls+feedback(q,g)+(g?'<div class="row sep"><button id="retry-question" type="button">再做一次</button><a class="link" href="wrongbook.html">打开错题本</a></div>':'')+'</article>';
  }
  function render(){
    let q=active();let el=$('questions');
    if(completed){let done=ids.filter(id=>hasGrade(byId[id])).length,correct=ids.filter(id=>state.graded[id]?.right).length;
      el.innerHTML='<div class="panel empty"><h2>本组练习结束</h2><p>本组 '+ids.length+' 题 · 已检测 '+done+' 题 · 当前答对 '+correct+' 题</p><p>还可以查看错题本或继续练习其他范围。</p><div class="row" style="justify-content:center"><a class="button-link" href="wrongbook.html">复习错题</a><button id="restart-group">再练本组</button><a href="sprint.html">返回考前冲刺</a></div></div>';
      $('restart-group').onclick=()=>{completed=false;redoSet=new Set(ids);pos=0;render()};stats();history();return;
    }
    if(!q){el.innerHTML='<div class="panel empty">当前范围没有题目。请切换范围、搜索条件或打开错题本。</div>';stats();history();return}
    el.innerHTML=draw(q);
    el.querySelectorAll('[data-choice]').forEach(b=>b.addEventListener('click',()=>answer(b.dataset.choice)));
    let form=$('fillform');if(form)form.addEventListener('submit',e=>{e.preventDefault();let v=$('fillanswer').value;if(!N(v)){$('fillanswer').focus();return}answer(v)});
    const retry=$('retry-question');if(retry)retry.onclick=()=>{redoSet.add(q.id);render();$('fillanswer')?.focus()};
    const flag=$('flag');if(flag)flag.onclick=()=>{state.marks[q.id]=!state.marks[q.id];save();render()};
    const skip=$('skip-show');if(skip)skip.onclick=()=>{state.graded[q.id]={answer:'',right:false,time:new Date().toISOString()};redoSet.delete(q.id);save();render()};
    stats();history();
  }
  function answer(a){
    let q=active();if(!q||gFor(q)||N(a)==='')return null;
    const correct=R.grade(state,q,a);if(correct===null)return null;
    redoSet.delete(q.id);if(!reviewMode&&!focus)state.cursor=q.id;save();render();
    return correct;
  }
  function go(i){
    if(!ids.length)return;if(i>=ids.length){completed=true;render();$('questions').scrollIntoView({block:'start'});return}
    completed=false;pos=Math.max(0,Math.min(ids.length-1,i));
    if(!reviewMode&&!focus){state.cursor=ids[pos];save()}render();$('questions').scrollIntoView({block:'start',behavior:'smooth'});
  }
  $('chapter').innerHTML='<option value="all">本文件全部章节</option>'+chapters.map(x=>'<option value="'+x.c+'">第 '+x.c+' 章　'+E(x.name)+'</option>').join('');
  for(let id of ['chapter','scope','filter','type']){$(id).value=state[id];$(id).onchange=()=>{state[id]=$(id).value;state.cursor=null;save();setList()} }
  $('search').value=state.search||'';$('search').oninput=()=>{state.search=$('search').value;state.cursor=null;save();setList()};
  $('prev').onclick=()=>go(pos-1);$('next').onclick=()=>go(pos+1);
  $('jump').onclick=()=>go(Math.max(0,Math.min(ids.length-1,Number($('goto').value||1)-1)));
  $('goto').onkeydown=e=>{if(e.key==='Enter')$('jump').click()};
  $('redo-range').onclick=()=>{if(!ids.length)return;completed=false;redoSet=new Set(ids);pos=0;render();$('questions').scrollIntoView({block:'start'})};
  $('module-wrong').onclick=()=>{setList({review:true});$('questions').scrollIntoView({block:'start'})};
  $('leave-review').onclick=()=>setList({initial:true});
  const query=new URLSearchParams(location.search),requested=query.get('review');
  if(requested&&!focus)setList({review:true,target:requested==='1'?null:requested,chapter:query.get('ch')});
  else setList(focus&&query.get('redo')==='1'?{allRedo:true}:{initial:true});
  if(old&&JSON.stringify(old)!==JSON.stringify(state))save();
  return {answer,go,render,getState:()=>state,active,setList};
}
root.ReviewPractice={start};
})(globalThis);