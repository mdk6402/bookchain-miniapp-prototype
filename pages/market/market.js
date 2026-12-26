const E=require('../../utils/e1')
const {recommend,match,money}=require('../../utils/recommend')
const toast=title=>wx.showToast({title,icon:'none'})
function inventory(db,p) {
  return E.stock(db).map(b=>b.heldBy && b.heldBy!==p.user?{...b,status:'已占用'}:b)
}
function context() {
  const db=E.load(),p=db.people[E.who()]
  const q=E.query(p,E.schedule(),db.catalog||E.mock)
  const books=inventory(db,p)
  return {db,p,q,books}
}
Page({
  data:{labels:E.labels,search:'',only:false,showConditions:false,showWants:false},
  togglePanel(e) {
    const field=e.currentTarget.dataset.field
    if (field==='showConditions' || field==='showWants') this.setData({[field]:!this.data[field]})
  },
  onShow() {
    const {db,p,q,books}=context()
    const locks=p.locks.filter(id=>books.some(b=>b.id===id && match(b,q)))
    if (locks.length!==p.locks.length) {
      db.stock.forEach(b=>{if(b.heldBy===p.user && !locks.includes(b.id)) delete b.heldBy})
      p.locks=locks
      E.save(db)
    }
    const result=recommend(books,q,locks)
    const plans=['single','combo'].map((k,i)=>{
      const s=result[k]
      return {...s,label:i?'组合推荐':'逐本低价',delta:(s.total-result.single.total)/100,
        items:s.items.map(b=>({...b,locked:locks.includes(b.id)}))}
    })
    const all=books.filter(b=>['在售','待补交接期'].includes(b.status) && b.owner!==p.user).map(b=>({
      ...b,condition:E.labels[b.grade-1],available:!!match(b,{...q,ids:[b.isbn]}),
      needed:q.ids.includes(b.isbn),wanted:p.wants.includes(b.isbn),quote:E.quote(b,db)
    }))
    const hits=all.filter(b=>p.interest && p.tag && b.title.includes(p.tag) && b.available)
    this.setData({p,plans,hits,all,missing:result.missing,exact:result.exact,count:q.ids.length,
      from:p.from,to:p.to,grade:p.grade,budget:p.budget/100,extra:p.extra/100,code:''})
    this.filter()
  },
  filter() {
    const {search,all,only}=this.data
    const shown=all.filter(b=>(!only||b.needed && b.available) &&
      [b.title,b.isbn,b.course,b.author].join(' ').toLowerCase().includes(search.toLowerCase()))
    this.setData({shown})
  },
  input(e) {
    const field=e.currentTarget.dataset.field
    this.setData({[field]:e.detail.value.trim()})
    if(field==='search') this.filter()
  },
  toggle(){this.setData({only:!this.data.only});this.filter()},
  rehearse(){
    this.onShow()
    const {plans,p}=this.data
    const items=plans[1].items
    if(!items.length || items.length>10 || plans[1].meetings.length>4)
      return toast('午间样例支持 1 至 4 组、最多 10 册')
    if(new Set(items.map(b=>b.owner)).size!==plans[1].meetings.length)
      return toast('同一卖家有多个交接期，请分开演练')
    if(!items.every(b=>b.location===items[0].location) ||
        items.some(b=>items.some(c=>c.to<b.from)))
      return toast('集中演练需要共同地点与交接期')
    wx.navigateTo({url:'/pages/handover/handover?from=market',success:r=>{
      r.eventChannel.emit('plan',{items,buyer:p.user,budget:p.budget})
    }})
  },
  grade(e){this.setData({grade:Number(e.detail.value)+1})},
  apply(){
    const {db,p,books}=context()
    const {budget,extra,grade,from,to}=this.data
    try {
      E.updatePeriod(p,{from,to})
      Object.assign(p,{budget:money(budget),extra:money(extra),grade})
      const q=E.query(p,E.schedule(),db.catalog||E.mock)
      recommend(books,q,p.locks)
      E.save(db)
      this.onShow()
    } catch(err){toast(err.message)}
  },
  want(e){
    const {db,p}=context()
    const id=e.currentTarget.dataset.id||this.data.code
    if (!/^\d{13}$/.test(id)||p.shelf.includes(id)) return toast('请核对 ISBN 或已有书架')
    if (p.wants.includes(id)) p.wants=p.wants.filter(x=>x!==id)
    else {p.wants.push(id);p.public=false}
    if (!p.wants.length) p.public=false
    E.save(db)
    this.onShow()
  },
  share(e){
    const {db,p}=context()
    p.public=!!e.detail.value && !!p.wants.length
    E.save(db)
    this.onShow()
  },
  lock(e){
    const {db,p,q,books}=context()
    const id=e.currentTarget.dataset.id
    const b=db.stock.find(b=>b.id===id)
    if (!b) return this.onShow()
    if (p.locks.includes(id)) {
      p.locks=p.locks.filter(x=>x!==id)
      delete b.heldBy
    } else {
      try { recommend(books,q,p.locks.concat(id)) }
      catch(err){toast(err.message);this.onShow();return}
      p.locks.push(id)
      b.heldBy=p.user
    }
    E.save(db)
    this.onShow()
  }
})
