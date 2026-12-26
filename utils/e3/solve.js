// 由 E3/build.js 从 ../E2/T06/solve.js 生成
'use strict'
const {model,parties}=require('./cost')
const ids=r=>r.plan.map(x=>x.id).sort().join('|')
function rank(r,mode='E'){
 const keys={
   B:[r.pair,r.total,r.count],C:[r.count,r.pair,r.total],D:[r.total,r.count,r.max],
   E:[r.count,r.max,r.total,-r.flex],noFair:[r.count,r.total,-r.flex],
   noShare:[r.count,r.max,r.pair+r.wait,-r.flex],noFlex:[r.count,r.max,r.total]
 }
 return [-r.covered,...keys[mode]]
}
function better(a,b,mode){
 if(!b)return true
 const x=rank(a,mode),y=rank(b,mode)
 for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]<y[i]
 return false
}
const clash=(a,b)=>a.t<b.t+b.s&&b.t<a.t+a.s&&parties(a).some(u=>parties(b).includes(u))
function explain(m,r){
 return m.d.jobs.filter(j=>!r.plan.some(x=>x.id===j.id)).map(j=>{
   const reasons=m.byId.get(j.id).map(x=>m.score([...r.plan,x]).error||'可尝试调整组合')
   return {id:j.id,orders:j.orders,reason:[...new Set(reasons)].join('；')||j.reason||'没有共同时间窗'}
 })
}
function solve(d,ms=3000){
 const m=model(d),jobs=d.jobs.slice().sort((a,b)=>a.options.length-b.options.length)
 const table=new Map(),stack=[],start=Date.now()
 let timeout=false,visited=0
 function visit(k){
   if(Date.now()-start>=ms){timeout=true;return}
   if(k===jobs.length){
     visited++
     const r=m.score(stack.slice())
     if(r.error)return
     const key=ids(r),row=table.get(key)||{}
     for(const mode of ['E','D','B'])if(better(r,row[mode],mode))row[mode]=r
     table.set(key,row);return
   }
   for(const x of m.byId.get(jobs[k].id)){
     if(stack.some(y=>clash(x,y)))continue
     stack.push(x);visit(k+1);stack.pop()
     if(timeout)return
   }
   visit(k+1)
 }
 visit(0)
 let best
 for(const row of table.values())if(better(row.E,best?.E))best=row
 const empty=m.score([])
 const {E:joint,D:time,B:independent}=best||{E:empty,D:empty,B:empty}
 return {joint,time,independent,gain:independent.total-joint.total,
   delta:joint.total-time.total,saved:time.count-joint.count,missing:explain(m,joint),
   timeout,visited,elapsed:Date.now()-start}
}
module.exports={solve,rank,better,clash,explain,ids}
