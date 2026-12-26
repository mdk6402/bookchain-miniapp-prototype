'use strict'
const {check,find,member,log,invalidate,detach,inspect,release}=require('./orders')
const {allocate,publicCard}=require('./signs')
const parties=m=>[m.buyer,m.seller]
const live=m=>['待确认','已约定','已核对'].includes(m.status)
function mine(d,user,id,version){
  const m=find(d.meetings,id)
  check(member(m,user))
  check(m.version===version,'约见版本已变，请刷新')
  return m
}
function windowOf(d,m){
  const depart=m.start-Math.max(...m.walk)-2
  const next=d.meetings.filter(n=>n!==m && live(n) && n.start>=m.end && parties(m).some(u=>member(n,u)))
  const leave=Math.min(m.end+10,m.start+10,m.limit,...next.map(n=>n.start),...m.orders.map(i=>find(d.orders,i).until))
  return {depart,remind:depart-15,deadline:depart-5,leave}
}
function reminder(d,m){
  const {remind,deadline,leave}=windowOf(d,m)
  if(!live(m)||m.verified)return m.status
  if(d.now>=leave)return '已到离开时间，可离开、改约或申诉'
  if(m.status==='待确认')return '时间地点待双方重新确认'
  if(m.ready.length===2)return '双方已确认，请携带约定教材'
  if(d.now>=deadline)return '尚未确认，建议暂缓出发，可无责取消或改约'
  return d.now<remind?'待发起行前确认':'请双方确认出发，卖家请携带教材'
}
function conflict(d,m){
  return d.meetings.some(n=>n.id!==m.id && live(n) && n.start<m.end && m.start<n.end && parties(n).some(u=>member(m,u)))
}
function create(d,orders,host,slot){
  const os=orders.map(id=>find(d.orders,id)), first=os[0]
  check(first && new Set(orders).size===orders.length && member(first,host) &&
    os.every(o=>o && !o.meeting && o.seller===first.seller && o.buyer===first.buyer &&
      o.status==='已预留' && o.until>=slot.end),'只能安排同一双方已预留的单册')
  check(Number.isInteger(slot.start)&&Number.isInteger(slot.end)&&slot.end>slot.start&&
    slot.start>d.now&&slot.limit>=slot.end&&slot.walk.length===2&&slot.walk.every(t=>Number.isInteger(t)&&t>=0),'时段或步行参数无效')
  const m={id:'M'+d.meetings.length,host,seller:first.seller,buyer:first.buyer,orders:orders.slice(),
    start:slot.start,end:slot.end,limit:slot.limit,walk:slot.walk,zone:slot.zone,group:slot.group,
    version:1,status:'待确认',ready:[],agreed:[],arrived:[],found:[],manual:[],chat:[],appeals:[],code:null}
  check(!conflict(d,m),'双方已有冲突约见')
  d.meetings.push(m)
  for(const o of os)o.meeting=m.id
  log(d,'新约见',m)
  return m
}
// 同组共享主标识。确认后的图案、子编号沿用，不因插入或撤销其他约见而重排。
function signs(d){
  const groups=new Map()
  for(const m of d.meetings.filter(live)){
    if(!groups.has(m.group))groups.set(m.group,{id:m.group,zone:m.zone,day:'模拟日',meetings:[]})
    const g=groups.get(m.group)
    if(m.sign)g.fixed=m.sign
    g.meetings.push(m)
  }
  return allocate([...groups.values()])
}
function assign(d){
  const rows=signs(d)
  for(const row of rows)check(row.sign,row.reason)
  for(const row of rows)for(const item of row.meetings){
    const m=find(d.meetings,item.id)
    m.suffix=item.suffix
    m.sign=row.sign
    m.landmark=row.landmark
  }
}
function card(d,m){
  if(m.status!=='已约定'||m.ready.length!==2||d.now>=windowOf(d,m).leave)return null
  const row=signs(d).find(r=>r.id===m.group)
  return row?publicCard(row,d.now,m.suffix):null
}
function personal(d,user,id,version){
  const m=mine(d,user,id,version)
  const {depart,remind,deadline,leave}=windowOf(d,m)
  const result={id,version,start:m.start,end:m.end,zone:m.zone,landmark:m.landmark,depart,remind,deadline,leave,
    status:m.status,notice:reminder(d,m),badge:card(d,m),chat:m.chat.map(x=>({mine:x.user===user,text:x.text})),
    until:Math.min(...m.orders.map(i=>find(d.orders,i).until)),ready:m.ready.includes(user),
    agreed:m.agreed.includes(user),arrived:m.arrived.includes(user),found:m.found.includes(user),manual:m.manual.includes(user)}
  if(m.verified)result.books=m.orders.map(i=>{
    const o=find(d.orders,i), b=find(d.stock,o.copy)
    return {order:i,copy:b.id,title:b.title,isbn:b.isbn,edition:b.edition,volume:b.volume,
      status:o.status,accepted:o.accept.includes(user),dispute:o.dispute||''}
  })
  return result
}
function once(list,user){check(!list.includes(user),'请等待另一方确认');list.push(user)}
function verify(d,m,user,method){
  m.verified=method
  m.status='已核对'
  m.code=null
  log(d,'核对成功 · '+method,m,user)
}
function action(d,user,id,version,op,value,token){
  const m=mine(d,user,id,version)
  const {deadline,remind,leave}=windowOf(d,m)
  if(op==='申诉'){
    check(m.status==='复核中'||(live(m)&&!m.verified&&d.now>=m.start),'尚未到约见时间')
    check(typeof value==='string'&&value.trim()&&value.length<=120,'请填写陈述')
    if(m.status!=='复核中')invalidate(d,m,'复核中',user)
    m.appeals.push({user,text:value,at:d.now})
    m.review='证据不足，无法判定'
    log(d,'申诉待复核，不计失约',m,user)
    return
  }
  if(op==='验书')return inspect(d,m,user,value.order,value.result)
  if(op==='付款自述'){
    check(m.verified && !m.paid && m.buyer===user)
    m.paid=true
    log(d,'买家自述已付款（模拟）',m,user)
    return
  }
  check(!m.verified,'已经核对，请勿重复使用')
  if(op==='取消'||op==='撤销单册'){
    check(live(m)||m.status==='需改约')
    if(op==='撤销单册')return detach(d,m,find(d.orders,value),'已取消',user)
    for(const oid of m.orders)release(d,find(d.orders,oid),'已取消',user)
    m.orders=[]
    invalidate(d,m,'已取消',user)
    return
  }
  check(live(m))
  if(op==='同意时段'){
    check(m.status==='待确认'&&!conflict(d,m)&&d.now<deadline,'需重新选择可达时段')
    once(m.agreed,user)
    if(m.agreed.length===2)m.status='已约定'
  }else{
    check(m.status==='已约定' && d.now<leave,'时段未确认或已结束，请改约')
    if(op==='行前确认'){
      check(d.now>=remind&&d.now<deadline,'不在行前窗口，请复核路程并改约')
      once(m.ready,user)
    }else if(op==='聊天'){
      check(typeof value==='string'&&value.trim()&&value.length<=80,'消息需为 1 至 80 字')
      m.chat.push({user,text:value.trim()})
    }else{
      check(card(d,m),'标识尚未生效或已过期')
      if(op==='到达')once(m.arrived,user)
      else if(op==='找到'){
        check(m.arrived.includes(user),'请先记录本人到达')
        once(m.found,user)
        if(m.found.length===2)log(d,'双方已见面',m,user)
      }else{
        check(m.found.length===2,'请双方分别确认找到对方')
        if(op==='出码'){
          const key=token?token():'演示-'+String(++d.seq).padStart(5,'0')
          m.code={key,issuer:user,id,version,until:Math.min(d.now+2,leave)}
          log(d,'本人出示临时码',m,user)
          return key
        }
        if(op==='扫码'){
          const code=m.code
          check(code && code.key===value && code.issuer!==user && member(m,code.issuer) &&
            code.id===id&&code.version===version&&code.until>d.now,'见面码不匹配、已使用或已过期')
          return verify(d,m,user,'见面码')
        }
        check(op==='手动核对'&&value===m.zone+' '+m.sign.name+' '+m.sign.num+'-'+m.suffix,'请核对地标与完整图文编号')
        once(m.manual,user)
        if(m.manual.length===2)return verify(d,m,user,'双方手动')
      }
    }
  }
  log(d,op,m,user)
}
module.exports={parties,live,mine,windowOf,reminder,conflict,create,assign,signs,card,personal,action}
