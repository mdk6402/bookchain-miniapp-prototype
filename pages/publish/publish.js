const E=require('../../utils/e1')
const {money}=require('../../utils/recommend')
const toast=title=>wx.showToast({title,icon:'none'})
Page({
  data:{locations:['校内自约','南区宿舍','北区宿舍','图文信息中心'],conditions:E.labels,
    title:'',course:'',isbn:'',price:'',condition:'保存较新',location:'校内自约',complete:false},
  onShow(){
    const db=E.load(), p=db.people[E.who()]
    const {keep}=E.audit(E.schedule(),p,db.catalog||E.mock)
    const own=E.stock(db).filter(b=>b.owner===p.user).map(b=>({...b,quote:E.quote(b,db)}))
    this.setData({p,own,keep,hits:E.reverse(db,p.user),from:p.from,to:p.to,
      ...(this.data.p && this.data.p.user!==p.user?{title:'',isbn:'',course:'',price:'',complete:false}:{})})
  },
  onInput(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value})},
  chooseCondition(e){this.setData({condition:E.labels[e.detail.value]})},
  chooseLocation(e){this.setData({location:this.data.locations[e.detail.value]})},
  pick(e){
    const db=E.load(),isbn=e.currentTarget.dataset.id
    const b=(db.catalog||E.mock).concat(db.stock).find(x=>x.isbn===isbn)
    this.setData({isbn,title:b?b.title:''})
  },
  submit(){
    const db=E.load(),p=db.people[E.who()]
    const {title,course,price,isbn,condition,location,complete,from,to}=this.data
    try {
      if (!title.trim() || !/^\d{13}$/.test(isbn)) throw Error('请填写版册与13位 ISBN')
      if (p.graduate && to>p.to) throw Error('截止日不能晚于离校日')
      const b={title:title.trim(),course,price:money(price),isbn,grade:E.labels.indexOf(condition)+1,
        location,complete,id:'U'+Date.now(),owner:p.user,status:'在售'}
      E.updatePeriod(b,{from,to})
      db.stock.unshift(b)
      E.save(db)
      this.setData({title:'',course:'',price:'',isbn:'',complete:false})
      this.onShow()
      toast('已在本机上架一册')
    } catch(err){toast(err.message)}
  },
  status(e){
    const db=E.load(),p=db.people[E.who()]
    const b=db.stock.find(b=>b.id===e.currentTarget.dataset.id && b.owner===p.user)
    if (!b || b.heldBy || b.status==='已售') return toast('不可操作')
    if (b.status==='在售') b.status='下架'
    else {
      if (!/^\d{13}$/.test(b.isbn)) return toast('请补齐信息后另行发布')
      if (!b.from) E.updatePeriod(b,p)
      b.status='在售'
    }
    E.save(db)
    this.onShow()
  },
  sold(e){
    const id=e.currentTarget.dataset.id
    wx.showModal({title:'模拟双方已确认交接',editable:true,placeholderText:'成交价可留空，不计入估价',success:r=>{
      if (!r.confirm) return
      const db=E.load(), b=db.stock.find(b=>b.id===id)
      if (!b || b.heldBy) return toast('请先释放演示预留')
      try {
        E.close(db,id,E.who(),(r.content||'').trim())
        E.save(db)
        this.onShow()
        toast('流转已记录，请更新书架')
      } catch(err){toast(err.message)}
    }})
  }
})
