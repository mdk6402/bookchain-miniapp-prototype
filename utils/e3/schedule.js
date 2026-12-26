'use strict'
const O=require('./orders'), M=require('./meeting')
const {solve}=require('./solve'),{model}=require('./cost'),{repair}=require('./repair')
// 样例午间可用窗已给出，复用 T05–07 求解，不读取学生真实路线。
function dataset(rows){
  const users={}
  const jobs=rows.map(m=>{
    for(const u of M.parties(m))users[u]={give:24,cap:10,wait:30}
    const s=m.end-m.start
    const options=[0,5,10,15].filter(i=>m.start+i+s<=m.limit).map(i=>({
      p:m.zone,w:'午间',t:m.start+i,s,first:m.start,last:m.limit-s,
      legs:{[m.buyer]:[m.walk[0],3,m.walk[0]+2],[m.seller]:[m.walk[1],3,m.walk[1]+2]}
    }))
    return {id:m.id,orders:m.orders,buyer:m.buyer,seller:m.seller,host:m.host,options}
  })
  return {jobs,users}
}
function schedule(d,host){
  const groups=new Map()
  for(const o of d.orders.filter(o=>o.status==='已预留'&&!o.meeting&&O.member(o,host))){
    const other=o.buyer===host?o.seller:o.buyer
    if(!groups.has(other))groups.set(other,[])
    groups.get(other).push(o)
  }
  O.check(groups.size>0&&groups.size<=4,'午间演示支持 1 至 4 组已预留约见')
  let t=720
  const rows=[...groups.values()].map((os,i)=>{
    const {buyer,seller}=os[0]
    const start=t
    t+=os.length===1?5:8
    return {id:'M'+(d.meetings.length+i),buyer,seller,host,orders:os.map(o=>o.id),start,end:t,
      walk:[4,8],zone:'东区',group:'E'+(d.meetings.length+1),limit:i===0?t+5:t+15}
  })
  const r=solve(dataset(rows))
  O.check(!r.timeout && r.joint.plan.length===rows.length,'需要另选时间')
  for(const row of rows){
    const x=O.find(r.joint.plan,row.id)
    M.create(d,row.orders,host,{...row,start:x.t,end:x.t+x.s})
  }
  M.assign(d)
  d.solver={count:r.joint.count,copies:r.joint.covered,total:r.joint.total}
}
function late(d,user,id,version,delay){
  const current=M.mine(d,user,id,version)
  O.check(M.live(current)&&!current.verified&&[5,10,15].includes(delay),'无法调整此约见')
  const rows=d.meetings.filter(m=>M.live(m)&&!m.verified)
  const m=model(dataset(rows)),plan=rows.map(x=>m.byId.get(x.id)[0])
  const r=repair(m,plan,{user,id,type:'late',delay,version})
  const changed=[]
  for(const c of r.changes){
    const x=O.find(rows,c.id), a=c.after
    const old=x.start
    const possible=a && a.t-Math.max(...x.walk)-7>d.now &&
      a.t+a.s<=Math.min(...x.orders.map(o=>O.find(d.orders,o).until)) &&
      !d.meetings.some(n=>n.verified&&n.start<a.t+a.s&&n.end>a.t&&M.parties(n).some(u=>O.member(x,u)))
    O.invalidate(d,x,possible?'待确认':'需改约',user)
    if(possible){x.start=a.t;x.end=a.t+a.s}
    changed.push({id:x.id,before:old,after:possible?x.start:null,notify:c.notify,version:x.version})
    for(const who of c.notify)O.log(d,possible?'新时段待双方确认':'无法顺延，请单独改约',x,who)
  }
  M.assign(d)
  return changed
}
function rebook(d,user,id,version){
  const m=M.mine(d,user,id,version)
  O.check(!m.verified&&(M.live(m)||m.status==='需改约'))
  const duration=m.end-m.start
  // 另一个已给出的共同空档，仍需双方确认，保护其他组时段。
  const start=[765,775,785,795].find(t=>t-17>d.now&&t+duration<=805&&
    m.orders.every(i=>O.find(d.orders,i).until>=t+duration)&&!M.conflict(d,{...m,start:t,end:t+duration}))
  O.check(start,'预留期内没有其他可达时段，请单独协商')
  O.invalidate(d,m,'待确认',user)
  Object.assign(m,{group:'补排'+id,start,end:start+duration,limit:805,sign:null,suffix:''})
  M.assign(d)
}
module.exports={dataset,schedule,late,rebook}
