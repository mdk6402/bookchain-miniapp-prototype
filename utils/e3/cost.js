// 由 E3/build.js 从 ../E2/T05/cost.js 生成
'use strict'
// 一条候选是双方均已通过时间窗检查的约见。w 标识同一段出行，t 是绝对分钟。
const parties=x=>[x.buyer,x.seller]
function personal(d,u,list){
 const limit=d.users[u], sorted=list.slice().sort((x,y)=>x.t-y.t)
 let walk=0,wait=0,inspect=0,peak=0,loadMinutes=0,known=true
 const fail=reason=>({error:u+' '+reason})
 for(let i=0;i<sorted.length;){
   const first=sorted[i]
   let j=i
   while(j<sorted.length&&sorted[j].w===first.w) j++
   const trip=sorted.slice(i,j), last=trip[trip.length-1]
   if(sorted.slice(j).some(x=>x.w===first.w)) return fail('行程交叉')
   let load=0,kg=0,idle=0
   for(const x of trip){
     if(!Number.isFinite(x.kg)) known=false
     if(x.seller===u){load+=x.orders.length;kg+=x.kg||0}
   }
   let distance=first.legs[u][0]
   if(i && sorted[i-1].t+sorted[i-1].s+sorted[i-1].legs[u][1]>first.t-distance)
     return fail('跨场时间冲突')
   for(let k=i;k<j;k++){
     const x=sorted[k], prev=sorted[k-1]
     if(x.t+x.s>(limit.leave??Infinity)) return fail('超过最晚离开时间')
     if(k>i){
       const transit=prev.p===x.p?0:d.between?.[prev.p]?.[x.p]
       if(!Number.isFinite(transit)) return fail('转场路径未知')
       const gap=x.t-prev.t-prev.s-transit
       if(gap<0) return fail('时间或转场冲突')
       distance+=transit;idle+=gap
     }
     inspect+=x.s
     peak=Math.max(peak,load)
     loadMinutes+=kg*(k===i?distance:(prev.p===x.p?0:d.between[prev.p][x.p]))
     const sign=x.buyer===u?1:-1
     load+=sign*x.orders.length;kg+=sign*(x.kg||0)
     peak=Math.max(peak,load)
   }
   loadMinutes+=kg*last.legs[u][1]
   const extra=distance+last.legs[u][1]-first.legs[u][2]
   if(!Number.isFinite(extra)||extra<0) return fail('路线数据异常')
   if(extra>(limit.walk??Infinity)) return fail('绕行超限')
   if(idle>(limit.wait??Infinity)) return fail('等待超限')
   if(peak>(limit.cap??Infinity)) return fail('携带超限')
   walk+=extra;wait+=idle;i=j
 }
 return {walk,wait,inspect,peak,kgMin:known?loadMinutes:null,cost:walk+wait+inspect}
}
function model(d){
 const byId=new Map(),orders=new Set(),memo=new Map()
 for(const m of d.jobs){
   if(byId.has(m.id)||!m.orders.length||m.buyer===m.seller||!parties(m).includes(m.host)) throw Error('约见数据错误')
   for(const id of m.orders){if(orders.has(id)) throw Error('订单重复');orders.add(id)}
   for(const u of parties(m)) if(!(d.users[u]?.give>=0)) throw Error('让步上限错误')
   const slots=m.options.map(o=>{
     if(!(o.t>=o.first&&o.t<=o.last&&o.s>0)) throw Error('不在时间窗')
     for(const u of parties(m)) if(!o.legs[u]||o.legs[u].length!==3||!o.legs[u].every(v=>Number.isFinite(v)&&v>=0)) throw Error('步行数据错误')
     return {...o,id:m.id,orders:m.orders,buyer:m.buyer,seller:m.seller,host:m.host,kg:m.kg}
   })
   byId.set(m.id,slots)
 }
 // 在该人同一组约见的双边可行候选中独立枚举，不要求集中，也不预扣让步。
 function baseline(u,list){
   const ids=list.map(x=>x.id).sort(),key=JSON.stringify([u,...ids])
   if(memo.has(key)) return memo.get(key)
   let best=Infinity
   const stack=[]
   function visit(i){
     if(i===ids.length){const c=personal(d,u,stack);if(!c.error) best=Math.min(best,c.cost);return}
     for(const x of byId.get(ids[i])){
       if(stack.some(y=>x.t<y.t+y.s&&y.t<x.t+x.s)) continue
       stack.push(x);visit(i+1);stack.pop()
     }
   }
   visit(0);memo.set(key,best);return best
 }
 function score(plan){
   const people=new Map(),seen=new Set(),persons={},events=new Set()
   let total=0,max=0,wait=0,pair=0,covered=0,flex=0
   for(const x of plan){
     if(!byId.get(x.id)?.includes(x)||seen.has(x.id)) return {error:'重复或未知约见'}
     seen.add(x.id);covered+=x.orders.length
     for(const u of parties(x)){
       if(!people.has(u))people.set(u,[])
       people.get(u).push(x)
       const [a,b,c]=x.legs[u];pair+=a+b-c
     }
     flex+=Math.min(10,x.last-x.t)
   }
   for(const [u,list] of people){
     const c=personal(d,u,list)
     if(c.error)return c
     c.base=baseline(u,list);c.give=c.cost-c.base
     if(c.give>d.users[u].give) return {error:u+' 让步 '+c.give+' > '+d.users[u].give}
     persons[u]=c;total+=c.cost;wait+=c.wait;max=Math.max(max,c.give)
     let prev
     for(const x of list.slice().sort((a,b)=>a.t-b.t)){
       if(x.host===u && (!prev||prev.w!==x.w||prev.p!==x.p||prev.host!==u)) events.add(x.id)
       prev=x
     }
   }
   return {plan,persons,covered,count:events.size,total,max,wait,pair,flex}
 }
 return {d,byId,score,baseline}
}
module.exports={model,personal,parties}
