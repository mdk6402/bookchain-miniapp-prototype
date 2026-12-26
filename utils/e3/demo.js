'use strict'
const E=require('../e1'), R=require('../recommend')
const O=require('./orders'), M=require('./meeting'), S=require('./schedule')
const {allocate,publicCard,palette}=require('./signs')
const clock=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
const clone=x=>JSON.parse(JSON.stringify(x))
const scenarios=['多人现场','一卖多买','逐册预约','行前确认','缺货补选','标识不足']
function seed(kind=scenarios[0],input){
  const source=E.seed()
  const buyer=input?input.buyer:'小林'
  const multi=kind==='一卖多买'
  const stock=clone(input?input.items:source.stock)
  const people={}
  for(const b of stock){
    delete b.heldBy
    delete b.order
    b.edition=b.edition||'模拟版'
    b.volume=b.volume||'全一册'
    people[b.owner]=people[b.owner]||{shelf:[],wants:[]}
    people[b.owner].shelf.push(b.isbn)
  }
  for(const u of [buyer,'同学丙','同学丁','候补甲','候补乙'])people[u]={shelf:[],wants:[]}
  const d=O.init(stock,people,680)
  d.kind=kind
  d.host=multi?'甲':buyer
  const q=input?{...source.people['小林'],user:buyer,ids:stock.map(b=>b.isbn),budget:input.budget}:
    E.query(source.people[buyer],[])
  people[buyer].wants=q.ids.slice()
  const rec=input?{items:stock,total:stock.reduce((s,b)=>s+b.price,0)}:R.recommend(stock,q).combo
  const chosen=(multi?stock.slice(0,3).map((b,i)=>i===2?{...b,id:'C8',owner:'甲'}:b):rec.items).slice().sort((a,b)=>a.id.localeCompare(b.id))
  if(multi){
    stock.push(chosen[2])
    people['甲'].shelf.push(chosen[2].isbn)
    people[buyer].wants=E.ids.slice(0,2)
    people['同学丙'].wants=[chosen[2].isbn]
  }
  d.before=clone(people)
  d.total=chosen.reduce((s,b)=>s+b.price,0)
  for(const b of chosen){
    const o=O.request(d,multi&&b.id==='C8'?'同学丙':buyer,b.id)
    if(kind!=='逐册预约'&&!input)O.decide(d,b.owner,o.id,'同意')
  }
  if(kind==='缺货补选'){
    O.decide(d,'甲','O1','取消')
    O.request(d,'同学丁','C1')
    const keep=d.orders.filter(o=>o.buyer===buyer&&O.active(o)).map(o=>o.copy)
    const next=R.recommend(stock.filter(b=>!b.heldBy||b.heldBy===buyer),q,keep).combo
    d.replacement=next.items.find(b=>!keep.includes(b.id)).id
    d.total=next.total
  }else if(input){
    d.location=stock[0].location
  }else if(kind==='逐册预约'){
    O.request(d,'候补甲','C0')
    O.request(d,'候补乙','C0')
  }else{
    S.schedule(d,d.host)
    if(kind==='多人现场'||kind==='标识不足'){
      for(const [i,who] of ['同学丙','同学丁'].entries()){
        const o=O.request(d,who,'C'+(4+i))
        O.decide(d,o.seller,o.id,'同意')
        M.create(d,[o.id],who,{zone:'南区',group:'邻'+i,start:720,end:728,walk:[4,8],limit:740})
      }
      M.assign(d)
    }
    for(const m of d.meetings)for(const u of M.parties(m))M.action(d,u,m.id,m.version,'同意时段')
    O.advance(d,695)
    if(kind!=='行前确认'){
      for(const m of d.meetings){
        O.advance(d,Math.max(d.now,M.windowOf(d,m).remind))
        for(const u of M.parties(m))M.action(d,u,m.id,m.version,'行前确认')
      }
      O.advance(d,Math.max(d.now,720))
    }
  }
  d.index=0
  d.offline=false
  d.publicOnly=false
  d.issued=''
  d.mono=false
  return d
}
function board(d){
  const events=new Map()
  for(const m of d.meetings.filter(x=>x.status==='已约定'&&x.ready.length===2&&d.now<M.windowOf(d,x).leave)){
    if(!events.has(m.group))events.set(m.group,{id:m.group,zone:m.zone,day:'模拟日',meetings:[]})
    const g=events.get(m.group)
    g.meetings.push(m)
    if(d.kind!=='标识不足')g.fixed=m.sign
  }
  return allocate([...events.values()],undefined,d.kind==='标识不足'?palette.slice(0,1):palette)
    .map(row=>row.reason?{reason:row.reason,zone:row.zone}:publicCard(row,d.now)).filter(Boolean)
}
function act(d,op,side='',value=''){
  const m=d.meetings[d.index]
  const user=m?m[side]:null
  if(op==='切换'){
    O.check(d.meetings[value])
    d.index=Number(value)
    d.issued=''
  }else if(op==='展示')d.publicOnly=!d.publicOnly
  else if(op==='灰度')d.mono=!d.mono
  else if(op==='弱网')d.offline=!d.offline
  else if(op==='前进')O.advance(d,d.now+Number(value))
  else if(op==='跳转')O.advance(d,Math.max(d.now,Number(value)))
  else{
    O.check(!d.offline,'模拟弱网，请按地标和编号寻找，恢复后由双方分别确认')
    if(op==='补选'){
      const o=O.request(d,d.host,d.replacement)
      O.decide(d,o.seller,o.id,'同意')
      d.replacement=''
    }else if(op==='排程'){
      S.schedule(d,d.host)
      d.index=0
    }else if(op==='预约'){
      const o=O.find(d.orders,value.id)
      O.decide(d,o[side],o.id,value.action)
    }else{
      const run=(name,v)=>M.action(d,user,m.id,m.version,name,v)
      if(op==='迟到'){
        const changes=S.late(d,user,m.id,m.version,Number(value))
        d.issued=''
        return changes.map(c=>c.id+' '+clock(c.before)+' → '+(c.after===null?'无法顺延，请单独改约':clock(c.after)+' 待确认')).join(' · ')
      }else if(op==='改约'){
        S.rebook(d,user,m.id,m.version)
        d.issued=''
      }else if(op==='出码'){
        d.issued=run(op)
        d.issuer=side
        d.previous={id:m.id,version:m.version,side,key:d.issued}
      }else if(op==='旧码'){
        const old=d.previous
        return M.action(d,user,m.id,old.version,'扫码',old.key)
      }else if(op==='扫码')run(op,d.issued)
      else if(op==='误扫')run('扫码','其他约见的码')
      else if(op==='手动核对')run(op,m.zone+' '+m.sign.name+' '+m.sign.num+'-'+m.suffix)
      else run(op,value)
    }
  }
  return ''
}
// 两个视角共用同一模拟时钟，先在副本上执行，验证失败时保留全部原始状态。
function step(original,op,side,value){
  const d=clone(original)
  try{
    const message=act(d,op,side,value)
    return {d,message:message||({'误扫':'','扫码':'核对完成，请逐册验书','弱网':d.offline?'模拟断网，保留文字地标':'已恢复，可手动核对'}[op]||op+'已记录')}
  }catch(err){return {d:original,message:err.message,error:true}}
}
function view(d){
  if(d.publicOnly)return {publicOnly:true,now:clock(d.now),mono:d.mono,cards:board(d)}
  const m=d.meetings[d.index], tasks=[]
  const list=d.meetings.map(x=>({id:x.id,when:clock(x.start),status:x.status,version:x.version}))
  const rows=d.orders.map(o=>{
    const b=O.find(d.stock,o.copy)
    return {id:o.id,copy:o.copy,buyer:o.buyer,seller:o.seller,status:o.status,until:O.active(o)?clock(o.until):'',
      pending:o.status==='待卖家确认',cancel:!o.meeting&&(O.active(o)||o.status==='候补')}
  })
  const panels=[]
  const result={kind:d.kind,total:d.total/100,now:clock(d.now),offline:d.offline,mono:d.mono,index:d.index,
    replacement:d.replacement||'',canSchedule:!m&&!d.replacement&&rows.some(o=>o.status==='已预留')&&!rows.some(o=>o.pending),
    cards:board(d),list,panels,rows,tasks,log:d.log.slice(-8).reverse().map(x=>clock(x.at)+' · '+x.id+' '+x.user+' '+x.what),
    sales:d.sales.length,met:d.log.filter(x=>x.what==='双方已见面').length,
    summary:d.solver?d.solver.copies+' 册 · '+d.solver.count+' 场 · '+d.solver.total+' 人·分钟':'逐册处理后安排时间',
    active:!!m && d.kind!=='标识不足',shelves:[]}
  if(!result.active)return result
  const w=M.windowOf(d,m)
  const badge=M.card(d,m)
  const onsite=!!badge
  const live=M.live(m)&&!m.verified
  Object.assign(result,{slot:clock(m.start)+' – '+clock(m.end),zone:m.zone+' · '+m.landmark,
    notice:M.reminder(d,m),badge,version:m.version,leave:clock(w.leave),depart:clock(w.depart),
    deadline:clock(w.deadline),remind:clock(w.remind),until:m.orders.length?clock(Math.min(...m.orders.map(i=>O.find(d.orders,i).until))):'—',
    hint:m.review||(!m.verified?'公共标识仅用于找人。请双方依次到达、找到对方，再核对。':'已核对共同书目，逐册确认后更新演示书架。'),
    paid:!!m.paid,verified:m.verified||'',failed:m.status==='需改约'})
  if(live){
    if(m.status==='已约定'&&d.now<w.remind)tasks.push({label:'到提醒时刻',time:w.remind})
    if(m.ready.length===2&&d.now<m.start)tasks.push({label:'到现场',time:m.start})
    if(d.now<w.leave)tasks.push({label:'到离开时刻',time:w.leave})
  }
  for(const side of ['buyer','seller']){
    const user=m[side], v=M.personal(d,user,m.id,m.version), buttons=[]
    const add=(op,label=op,value='',main=false)=>buttons.push({op,label,value,main})
    if(m.status==='待确认'&&!v.agreed)add('同意时段','同意新时段','',true)
    if(m.status==='已约定'){
      if(!v.ready&&d.now>=w.remind&&d.now<w.deadline)add('行前确认','确认出发','',true)
      if(onsite){
        if(!v.arrived)add('到达','我已到达','',true)
        else if(!v.found)add('找到','已找到对方','',true)
        if(m.found.length===2){
          add('出码','出示见面码','',!m.code)
          if(d.issued&&d.issuer!==side)add('扫码','模拟扫码','',true)
          add('误扫','模拟误扫')
          if(!v.manual)add('手动核对','核对地标与编号')
        }
      }
      if(d.now<w.leave)add('聊天','发送地标消息','我在'+m.landmark+'旁，按子编号碰面。')
    }
    if(m.verified){
      if(side==='buyer'&&!m.paid)add('付款自述','记录模拟付款')
      if(d.issued&&side!==d.issuer)add('扫码','重复扫码')
    }
    if(d.previous&&d.previous.id===m.id&&d.previous.side!==side&&d.previous.version!==m.version)
      add('旧码','试扫变更前旧码')
    if(live&&d.now<m.end){
      add('迟到','晚到 5 分钟',5)
      add('迟到','晚到 10 分钟',10)
    }
    if(live||m.status==='需改约'){add('改约','另选时段');add('取消','无责取消')}
    if((live&&d.now>=m.start)||m.status==='复核中')add('申诉','离开并申诉',side==='buyer'?'按时到达，未联系上对方':'已在现场等候，未见对方')
    const role=side==='buyer'?'买家':'卖家'
    const common=m.orders.map(i=>O.find(d.stock,O.find(d.orders,i).copy))
    const shelf=p=>{
      const ids=p[user].shelf
      const titles=m.verified?common.filter(b=>ids.includes(b.isbn)).map(b=>b.title):[]
      return ids.length+' 版'+(titles.length?'（本次 '+titles.join('、')+'）':'')
    }
    result.shelves.push({role,before:shelf(d.before),after:shelf(d.people)})
    panels.push({role,side,buttons,carry:live&&side==='seller'?'请携带本次预约的 '+m.orders.length+' 册教材':'',
      code:m.code&&d.issuer===side&&m.code.until>d.now&&onsite?d.issued:'',
      state:v.manual?'已手动核对':v.found?'已找到':v.arrived?'已到达':v.ready?'已确认出发':v.agreed?'时段已同意':'待确认',
      chat:v.chat.map(c=>(c.mine?'我':'对方')+' · '+c.text),books:(v.books||[]).map(b=>({...b,
        open:O.active(O.find(d.orders,b.order)),buyer:side==='buyer'}))})
  }
  return result
}
module.exports={seed,step,view,scenarios,clock,board}
