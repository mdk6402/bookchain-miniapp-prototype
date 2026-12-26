// 由 E3/build.js 从 ../E2/T07/repair.js 生成
'use strict'
const {parties}=require('./cost')
const {clash}=require('./solve')
// 只生成建议。调用方保存原版，双方重新确认后才可切换版本。
function repair(m,plan,event){
 const {user,type,delay=0,version=1}=event
 if(!['late','cancel','absent'].includes(type)||type==='late'&&!(delay>0))throw Error('异常类型或延迟无效')
 const own=plan.filter(x=>parties(x).includes(user)).sort((a,b)=>a.t-b.t)
 const anchor=event.id?own.find(x=>x.id===event.id):own[0]
 if(!anchor)throw Error('找不到该参与者的约见')
 const scope=own.filter(x=>x.w===anchor.w&&x.t>=anchor.t)
 const ready=anchor.t+delay
 const changed=scope.filter(x=>type!=='late'||x.t<ready)
 const frozen=plan.filter(x=>!changed.includes(x))
 const candidates=changed.map(x=>({x,slots:type!=='late'?[]:m.byId.get(x.id).filter(y=>
   y.t>=ready&&y.t>=x.t&&!frozen.some(z=>clash(y,z)))
   .sort((a,b)=>Number(b.p===x.p&&b.w===x.w)-Number(a.p===x.p&&a.w===x.w)||a.t-b.t)}))
   .sort((a,b)=>a.x.last-a.x.first-(b.x.last-b.x.first))
 let best,tries=0
 function visit(k,stack,local){
   if(++tries>4000)return
   if(k===candidates.length){
     const r=m.score(frozen.concat(stack))
     if(!r.error&&(!best||r.covered>best.covered||r.covered===best.covered&&
       (local>best.local||local===best.local&&r.total<best.total)))best={...r,local}
     return
   }
   const {x,slots}=candidates[k]
   for(const y of slots)if(!stack.some(z=>clash(z,y)))visit(k+1,[...stack,y],local+Number(y.w===x.w&&y.p===x.p))
   visit(k+1,stack,local)
 }
 visit(0,[],0)
 const after=best?.plan||frozen
 const changes=changed.map(x=>{
   const y=after.find(z=>z.id===x.id)
   return {id:x.id,orders:x.orders,before:x,after:y||null,notify:parties(x),
     status:y?'待双方确认':type==='late'?'无法顺延，单独改约':type==='cancel'?'取消本次约见，保留预留':'未到，待复核'}
 })
 return {before:plan,after,changes,checked:scope.map(x=>x.id),affected:changes.filter(c=>c.id!==anchor.id).length,
   repaired:changes.filter(c=>c.after).length,invalidReminders:changes.map(c=>c.id+'@'+version),
   pendingVersion:version+1,needsReview:!best,truncated:tries>4000}
}
module.exports={repair}
