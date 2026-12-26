'use strict'
function init(stock,people,now=680){
  if(new Set(stock.map(x=>x.id)).size!==stock.length)throw Error('实物重复')
  return {stock,people,now,orders:[],meetings:[],sales:[],log:[],seq:0}
}
function check(ok,msg='无权操作或记录不存在'){if(!ok)throw Error(msg)}
const find=(arr,id)=>arr.find(x=>x.id===id)
const active=o=>['待卖家确认','已预留','待验收'].includes(o.status)
const buyers=(d,copy)=>d.orders.filter(o=>o.copy===copy && o.status==='候补')
const member=(m,user)=>!!m&&(m.seller===user||m.buyer===user)
const log=(d,what,item,user='系统')=>d.log.push({at:d.now,what,id:item.id,version:item.version||0,user})
function hold(d,b,o){
  check(!b.order && !b.heldBy && b.status==='在售','实物不可预留')
  b.order=o.id
  b.heldBy=o.buyer
  o.status='待卖家确认'
  o.until=d.now+15
  log(d,'锁定实物',o)
}
function request(d,user,copy){
  const b=find(d.stock,copy)
  check(b && b.owner!==user && b.status==='在售' && (!b.heldBy||b.order),'不可申请此册')
  check(!d.orders.some(o=>o.copy===copy&&o.buyer===user&&(active(o)||o.status==='候补')),'请勿重复申请')
  const o={id:'O'+d.orders.length,copy,buyer:user,seller:b.owner,status:'候补',applied:d.now,accept:[]}
  d.orders.push(o)
  if(!b.order)hold(d,b,o)
  else log(d,'加入候补',o,user)
  return o
}
function release(d,o,status,user){
  const b=find(d.stock,o.copy)
  o.status=status
  log(d,status,o,user)
  if(b.order!==o.id)return
  delete b.order
  delete b.heldBy
  const queue=buyers(d,o.copy)
  if(b.status==='在售'){
    if(queue.length)hold(d,b,queue[0])
  }else for(const q of queue)release(d,q,'书源关闭',user)
}
function decide(d,user,id,action){
  const o=find(d.orders,id)
  check(member(o,user))
  check(!o.meeting,'已排程，请从约见中操作')
  if(action==='取消'){
    check(active(o)||o.status==='候补','已结束')
    release(d,o,'已取消',user)
    return
  }
  check(user===o.seller && o.status==='待卖家确认' && d.now<o.until)
  if(action==='拒绝')return release(d,o,'已拒绝',user)
  check(action==='同意')
  o.status='已预留'
  o.until=d.now+150
  log(d,'确认预留',o,user)
}
function invalidate(d,m,status,user){
  log(d,'旧提醒与见面码失效',m,user)
  m.version++
  m.code=null
  m.manual=[]
  m.ready=[]
  m.agreed=[]
  m.arrived=[]
  m.found=[]
  m.chat=[]
  m.status=status
  log(d,status,m,user)
}
function detach(d,m,o,reason,user){
  check(o && !m.verified && member(m,user) && m.orders.includes(o.id)&&active(o))
  release(d,o,reason,user)
  m.orders=m.orders.filter(id=>id!==o.id)
  invalidate(d,m,m.orders.length?'待确认':reason,user)
}
function advance(d,now){
  check(Number.isSafeInteger(now)&&now>=d.now,'时间不能倒退')
  d.now=now
  for(const o of d.orders){
    if(!active(o)||now<o.until)continue
    const m=find(d.meetings,o.meeting)
    if(m && (m.verified||m.status==='复核中'))continue
    if(m)detach(d,m,o,'预留超时',o.buyer)
    else release(d,o,'预留超时')
  }
}
function inspect(d,m,user,id,result){
  const o=find(d.orders,id)
  check(m.verified && member(m,user) && m.orders.includes(id) && member(o,user) && active(o),'请先核对本次共同订单')
  const b=find(d.stock,o.copy)
  check(b.order===id,'预留已变动')
  if(result==='拒收'){
    check(user===o.buyer)
    o.dispute='版本争议'
    b.status='待复核'
    release(d,o,'已拒收',user)
  }else{
    check(result==='收讫'||result==='待处理')
    if(result==='待处理'){
      o.accept=[]
      o.status='待验收'
      log(d,'待处理',o,user)
      return
    }
    check(!o.accept.includes(user),'已确认，请等待另一方')
    o.accept.push(user)
    o.status='待验收'
    log(d,'个人确认交接',o,user)
    if(o.accept.length===2){
      b.status='已售'
      release(d,o,'已成交',user)
      const p=d.people[o.buyer]
      p.wants=p.wants.filter(x=>x!==b.isbn)
      if(!p.shelf.includes(b.isbn))p.shelf.push(b.isbn)
      const owner=d.people[o.seller]
      owner.shelf=owner.shelf.filter(x=>x!==b.isbn)
      d.sales.push({order:id,id:b.id,isbn:b.isbn,paid:null,confirmed:true,time:d.now})
      log(d,'已流转一册，请核对双方书架',o)
    }
  }
  if(m.orders.every(i=>!active(find(d.orders,i))))m.status='已结束'
}
module.exports={init,check,find,active,member,log,request,release,decide,invalidate,detach,advance,inspect}
