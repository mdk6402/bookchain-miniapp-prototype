const P=require('../../utils/portrait')
const E=require('../../utils/e1')
const toast=title=>wx.showToast({title,icon:'none'})
Page({
  data:{users:E.users,table:'',showPlan:false,showCatalog:false},
  togglePanel(e) {
    const field=e.currentTarget.dataset.field
    if (field==='showPlan' || field==='showCatalog') this.setData({[field]:!this.data[field]})
  },
  onShow() {
    const db=E.load(), p=db.people[E.who()], list=E.schedule()
    const catalog=db.catalog||E.mock
    const shelf=p.shelf.map(id=>{
      const row=catalog.concat(db.stock).find(x=>x.isbn===id)
      return {id,title:row?row.title:'手填书目'}
    })
    const audit=E.audit(list,p,catalog)
    const groups=p.track?E.plan(p.track,p.customPlan).map(g=>({...g,courses:g.courses.map(c=>({...c,
      displayCode:p.track==="custom"?(c.originalCode||"无代码"):c.code,completed:(p.completed||[]).includes(c.code),followed:p.follow.includes(c.name)
    }))})):[]
    this.setData({p,list,shelf,custom:!!db.catalog,groups,profile:P.portrait(p,list,audit),...audit})
  },
  user(e) {
    wx.setStorageSync('e1_user',E.users[e.detail.value])
    this.setData({table:'',manualId:''})
    this.onShow()
  },
  change(e) {
    const db=E.load(), p=db.people[E.who()], field=e.currentTarget.dataset.field
    let v=e.detail.value
    if (field==='year' && v && !/^\d{4}$/.test(v)) {toast('入学年应为四位数');this.onShow();return}
    if (field==='to' && v<p.from) return toast('请先调整找教材页的起始日')
    p[field]=v
    E.save(db)
    this.onShow()
  },
  toggle(e) {
    const db=E.load(),p=db.people[E.who()]
    const {id,field}=e.currentTarget.dataset
    const code=id||this.data.manualId
    if (!code || (field==='shelf' && !/^\d{13}$/.test(code))) return toast('请填13位 ISBN')
    if (field==="completed" && !p.completed) p.completed=[]
    if (p[field].includes(code)) p[field]=p[field].filter(x=>x!==code)
    else {
      p[field].push(code)
      if (field==='shelf') p.wants=p.wants.filter(x=>x!==code)
    }
    E.save(db)
    this.setData({manualId:''})
    this.onShow()
  },
  input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value.trim()})},
  catalog(e) {
    const db=E.load()
    try { db.catalog=e.currentTarget.dataset.reset?null:E.parseTable(this.data.table) }
    catch(err){return toast(err.message)}
    E.save(db)
    this.setData({table:''})
    this.onShow()
  },
  clearProfile() {
    wx.showModal({title:'清除学习画像？',content:'删除专业、年级、培养计划、已修、关注、兴趣与各学期课表。书架、发布和独立求书保留。',success:r=>{
      if (!r.confirm) return
      const db=E.load()
      Object.assign(db.people[E.who()],{track:'',major:'',year:'',term:'秋2',completed:[],follow:[],
        tag:'',interest:false,graduate:false,bound:false,history:{},customPlan:null})
      wx.removeStorageSync(E.courseKey())
      E.save(db)
      this.onShow()
    }})
  },
  clear() {
    wx.showModal({title:'删除此身份各学期课表？',content:'所有已保存课表及相关推荐会清除。培养计划、手动标注的已修、书架及独立求书保留。',success:r=>{
      if (r.confirm) {wx.removeStorageSync(E.courseKey());const db=E.load();db.people[E.who()].history={};E.save(db);this.onShow()}
    }})
  }
})
