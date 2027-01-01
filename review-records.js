(function(root){
'use strict';
const norm=s=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toUpperCase();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const right=(q,a)=>!q.skip&&norm(a)!==''&&(q.t===2?(q.accept||[q.k]).some(k=>norm(a).replace(/[；;，,、]/g,';')===norm(k).replace(/[；;，,、]/g,';')):q.k===a);
const answerText=(q,a)=>String(q.t===2?(a??''):(q.o?.[a]??a??'')).slice(0,300);
function blank(){return {answers:{},marks:{},graded:{},attempt:null,history:[],scope:'ppt',chapter:'all',type:'all',filter:'all',search:'',wrongBook:{},practiceStats:{total:0,correct:0}}}
function safe(s){let v={...blank(),...(s||{})};for(let k of ['answers','marks','graded','wrongBook','practiceStats'])if(!v[k]||typeof v[k]!=='object'||Array.isArray(v[k]))v[k]=blank()[k];return v}
function derive(s,bank,aliases={}){
  s=safe(s);let idMap=Object.fromEntries(bank.map(q=>[q.id,q])),out={};
  for(let [raw,record] of Object.entries(s.wrongBook)){
    let id=idMap[raw]?raw:aliases[raw]?.to;
    if(!idMap[id]||!record||typeof record!=='object')continue;
    let prior=out[id];if(!prior||String(record.lastWrongAt||'')>=String(prior.lastWrongAt||''))out[id]={...record,count:Math.max(1,Number(record.count)||1)};
  }
  // Historical incorrect responses are imported once; unanswered old exam items are not mistakes.
  if(!s.wrongBookV1)for(let [raw,g] of Object.entries(s.graded)){
    if(!g||g.right!==false||norm(g.answer)==='')continue;
    let id=idMap[raw]?raw:aliases[raw]?.to,q=idMap[id];if(!q||q.skip||out[id])continue;
    const rule=aliases[raw],changed=(!s.bankV3&&!!rule?.changed)||raw!==id;
    const a=changed?rule?.map?.fill?g.answer:rule?.map?.[g.answer]:g.answer;
    out[id]={count:1,pending:true,lastWrongAt:g.time||null,firstAt:g.time||null,lastWrongText:a===undefined?'':answerText(q,a),legacy:true};
  }
  return out;
}
function prepare(s,bank,aliases={}){
  let v=safe(s);v.wrongBook=derive(v,bank,aliases);v.wrongBookV1=true;
  const byId=Object.fromEntries(bank.map(q=>[q.id,q]));
  if(!v.bankV3){
    for(let [from,r] of Object.entries(aliases)){
      let to=r.to,old=v.answers[from],mapped=r.map?.fill?old:r.map?.[old];
      if(v.marks[from])v.marks[to]=true;
      if(from===to){
        if(r.reset||old&&mapped===undefined){if(old!==undefined)(v.legacyAnswers||={})[from]=old;delete v.answers[from]}
        else if(mapped!==undefined)v.answers[to]=mapped;
        delete v.graded[to];
      } else if(!v.answers[to]&&mapped!==undefined){v.answers[to]=mapped;delete v.graded[to]}
    }
    v.bankV3=true;
    if(v.scope==='core'||v.scope==='original')v.scope='ppt';
    if(v.attempt?.wrong)v.attempt.wrong=[...new Set(v.attempt.wrong.map(k=>aliases[k]?.to||k).filter(k=>byId[k]))];
  }
  return v;
}
function grade(s,q,a,at=new Date().toISOString()){
  if(!q||norm(a)===''||q.skip)return null;
  a=String(a).slice(0,300);if(q.t!==2&&!Object.hasOwn(q.o||{},a))return null;
  let correct=right(q,a);
  s.answers[q.id]=a;s.graded[q.id]={answer:a,right:correct,time:at};
  let stats=s.practiceStats||={total:0,correct:0};stats.total=(Number(stats.total)||0)+1;stats.correct=(Number(stats.correct)||0)+(correct?1:0);
  let rec=s.wrongBook[q.id];
  if(!correct)s.wrongBook[q.id]={count:(Number(rec?.count)||0)+1,pending:true,firstAt:rec?.firstAt||at,lastWrongAt:at,lastWrongText:answerText(q,a),correctedAt:null,legacy:false};
  else if(rec)s.wrongBook[q.id]={...rec,pending:false,correctedAt:at};
  return correct;
}
root.ReviewRecords={norm,esc,right,answerText,blank,safe,derive,prepare,grade};
})(globalThis);