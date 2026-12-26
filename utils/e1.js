const {nameKey}=require('./courseText')
const {courses,plan,terms}=require('./plan')
const {match,money,date,reference}=require('./recommend')
const users=['本人','小林','甲','乙']
const ids=['9780000000019','9780000000026','9780000000033','9780000000040']
const titles=['数据库系统概论','计算机组成原理','计算机网络','概率论与数理统计']
const labels=['明显使用痕迹','少量划线','轻微笔记','保存较新']
const key='bookchain_e1_v1'
const who=()=>wx.getStorageSync('e1_user') || users[0]
const courseKey=()=>who()==='本人'?'bookchain_courses':'courses_'+who()
const schedule=()=>wx.getStorageSync(courseKey())||[]
function save(db) {
  for (const p of Object.values(db.people)) {
    if (!p.locks.length) continue
    const list=wx.getStorageSync(p.user==='本人'?'bookchain_courses':'courses_'+p.user)||[]
    const q=query(p,list,db.catalog||mock)
    const available=stock(db)
    p.locks=p.locks.filter(id=>available.some(b=>b.id===id && b.heldBy===p.user && match(b,q)))
    for (const b of db.stock) if (b.heldBy===p.user && !p.locks.includes(b.id)) delete b.heldBy
  }
  wx.setStorageSync(key,db)
}
function seed() {
  const people={}
  users.forEach(user=>{
    people[user]={user,major:'',year:'',track:'',term:'秋2',graduate:false,interest:false,tag:'网络',
      from:'2027-06-01',to:'2027-06-30',grade:2,budget:8000,extra:200,shelf:[],wants:[],locks:[],follow:[]}
  })
  Object.assign(people['小林'],{year:'2025',major:'网络工程',track:'2025',wants:ids.slice()})
  Object.assign(people['甲'],{year:'2023',major:'网络工程',graduate:true,to:'2027-06-15'})
  const stock=[1600,2000,1900,1700,1500,2000,1800,1700].map((price,i)=>({
    id:'C'+i,isbn:ids[i%4],owner:['甲','甲','乙','乙','丙','丁','戊','己'][i],
    title:titles[i%4]+' · 模拟版',grade:i<4?4:3,price,status:'在售',complete:true,
    location:'图文信息中心',from:'2027-06-01',to:'2027-06-15'
  }))
  return {people,stock,sales:[],catalog:null}
}
function load() {
  let db=wx.getStorageSync(key)
  if (!db) {
    db=seed()
    for (const b of wx.getStorageSync('bookchain_listings')||[]) {
      db.stock.push({...b,owner:b.id.startsWith('u')?'本人':'旧样例',price:money(b.price),
        grade:labels.indexOf(b.condition)+1,status:'待补交接期',complete:false,from:'',to:''})
    }
    save(db)
  }
  return db
}
const mock=titles.map((name,i)=>({name,section:i?'*':'01',isbn:ids[i],title:name+' · 模拟版',source:'本期'}))
mock.push({...mock[0],section:'02',isbn:'9780000000057',title:'数据库 · 模拟二版'},
  {...mock[2],name:'互联网协议分析'}, {...mock[1],name:'离散数学',source:'历史'},
  {...mock[0],name:'操作系统',section:'*'}, {...mock[1],name:'操作系统'})
function parseTable(text) {
  const lines=text.trim().split(/\r?\n/)
  if (lines.shift()!=='课程,教学班,ISBN,书名版册,来源' || !lines.length) throw Error('请按模板粘贴目录')
  const names=new Map()
  return lines.map((line,i)=>{
    const fields=line.split(',').map(x=>x.trim())
    const [name,section,isbn,title,source]=fields
    if (fields.length!==5 || fields.some(x=>!x) || !/^\d{13}$/.test(isbn) ||
        !['本期','历史'].includes(source) || (names.has(isbn)&&names.get(isbn)!==title)) throw Error('请核对第'+(i+2)+'行')
    names.set(isbn,title)
    return {name,section,isbn,title,source}
  })
}
function audit(list,p,catalog=mock) {
  const books=new Map(), review=[]
  for (const c of list) {
    const rows=catalog.filter(x=>nameKey(x.name)===nameKey(c.name))
    const current=rows.filter(x=>x.source==='本期' && (x.section==='*'||!c.section||x.section===c.section))
    const sections=rows.filter(x=>x.source==='本期' && x.section!=='*')
    if (!current.length || new Set(current.map(x=>x.isbn)).size!==1 || (!c.section && sections.length && !current.some(x=>x.section==='*'))) {
      const reason=!rows.length?'暂无目录':!rows.some(x=>x.source==='本期')?'仅历史记录':
        !c.section && sections.length?'请补教学班':'班级不符或来源冲突'
      review.push({name:c.name,reason,options:rows.map(x=>x.section+' '+x.title+' '+x.isbn+' '+x.source).join(' / ')})
      continue
    }
    const r=current[0]
    if (!books.has(r.isbn)) books.set(r.isbn,{isbn:r.isbn,title:r.title,names:[],held:p.shelf.includes(r.isbn)})
    books.get(r.isbn).names.push(c.name)
  }
  const resolved=Array.from(books.values())
  const future=p.track?plan(p.track,p.customPlan).slice(terms.indexOf(p.term)+1):[]
  const keep=p.shelf.filter(id=>books.has(id)||future.some(t=>t.courses.some(c=>!(p.completed||[]).includes(c.code) && catalog.some(r=>nameKey(r.name)===nameKey(c.name) && r.isbn===id))))
  return {resolved,review,keep,missing:resolved.filter(b=>!b.held).map(b=>b.isbn)}
}
function query(p,list,catalog) {
  const needs=audit(list,p,catalog).missing
  return {...p,ids:[...new Set(needs.concat(p.wants))].filter(id=>!p.shelf.includes(id))}
}
function stock(db) {
  return db.stock.map(b=>{
    const owner=db.people[b.owner]
    return owner && owner.graduate && owner.to<b.to?{...b,to:owner.to}:b
  })
}
function reverse(db,user) {
  const result=[]
  for (const p of Object.values(db.people)) {
    if (!p.public || p.user===user) continue
    const hits=stock(db).filter(b=>b.owner===user && !b.heldBy && match(b,{...p,ids:p.wants.filter(id=>!p.shelf.includes(id))}))
    if (hits.length) result.push({user:p.user,books:hits.map(b=>b.id+' '+b.title).join('、')})
  }
  return result
}
function quote(b,db) {
  const r=reference(b,db.stock,db.sales)
  return '在售标价 '+(r.asks.length?Math.min(...r.asks)/100+'–'+Math.max(...r.asks)/100+' 元':'暂无')+
    ' · 近一年同版附件齐全成交 '+r.n+' 笔'+(r.range?'，按品相与日期加权，中位 '+r.range[1]/100+' 元，区间 '+r.range[0]/100+'–'+r.range[2]/100:'，暂无可靠估价')
}
function close(db,id,owner,paid) {
  const b=db.stock.find(x=>x.owner===owner && x.id===id && x.status==='在售')
  if (!b) throw Error('书源已变动')
  const amount=paid===''?null:money(paid)
  b.status='已售'
  db.sales.push({...b,paid:amount,confirmed:true,time:Date.now()})
}
function updatePeriod(p,v) {
  if (!date(v.from)||!date(v.to)||v.from>v.to) throw Error('请核对起止日期')
  Object.assign(p,{from:v.from,to:v.to})
}
module.exports={users,who,courseKey,schedule,load,save,seed,ids,titles,labels,parseTable,audit,query,stock,reverse,quote,close,updatePeriod,mock,courses,plan,terms}
