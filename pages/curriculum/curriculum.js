const C=require('../../utils/curriculum')
const {terms}=require('../../utils/plan')
const {termLabels}=require('../../utils/portrait')
const tip=title=>wx.showToast({title,icon:'none'})
Page({
  data:{pages:[],busy:false,rows:[],major:'',year:'',majors:[],years:[],labels:termLabels,
    editor:null,progress:'',...C.review([],'')},
  onLoad(){
    this.results=[]
    this.serial=0
    this.channel=this.getOpenerEventChannel()
    this.channel.on('edit',plan=>{
      this.initial={major:plan.major,year:plan.year,courses:plan.courses.map(c=>({
        name:c.name,code:c.originalCode,term:c.term,kind:c.kind
      }))}
      this.rebuild()
    })
  },
  onUnload(){this.closed=true},
  choose(){
    if(this.data.busy) return
    wx.chooseMedia({count:9,mediaType:['image'],sourceType:['album','camera'],sizeType:['original'],
      success:({tempFiles})=>{
        if(!tempFiles.length) return
        this.beforeRebuild(()=>{
          const batch=tempFiles.map(f=>({id:++this.serial,path:f.tempFilePath,status:'等待识别'}))
          this.results.push(...batch)
          this.process(batch)
        })
      }})
  },
  beforeRebuild(action){
    if(!this.edited) return action()
    wx.showModal({title:'重新合并原始识别结果？',content:'这会重置本页手动修改。建议先完成所有图片的添加和重试，再校对课程。',success:r=>{if(r.confirm)action()}})
  },
  sync(){
    this.setData({pages:this.results.map(({id,path,status,error})=>({id,path,status,error:!!error}))})
  },
  async recognize(path){
    if (!getApp().globalData.cloudReady || !wx.cloud) throw Error('云开发未就绪，请检查配置')
    const imageBase64=await new Promise((resolve,reject)=>wx.getFileSystemManager().readFile({
      filePath:path,encoding:'base64',success:r=>resolve(r.data),fail:()=>reject(Error('读取失败，请重新选择图片'))
    }))
    if(imageBase64.length>4194304) throw Error('超过 3 MB，请裁成多张截图')
    const {result}=await wx.cloud.callFunction({name:'recognizeTimetable',data:{mode:'curriculum',imageBase64}})
    if (!result || result.planVersion!==1) throw Error(result && result.error || '请先更新培养计划识别云函数')
    if (!Array.isArray(result.courses)||!result.courses.length) throw Error('未读到课程，请更换清晰截图')
    return result
  },
  async process(batch){
    if(this.data.busy) return
    this.setData({busy:true})
    for(const [i,page] of batch.entries()){
      if(this.closed) return
      page.error=false
      page.status='识别中'
      this.sync()
      this.setData({progress:'正在识别 '+(i+1)+' / '+batch.length})
      try {
        page.result=await this.recognize(page.path)
        page.status=page.result.courses.length+' 行'
      } catch(e){
        page.error=true
        page.status=e.message||e.errMsg||'识别失败'
      }
    }
    if(this.closed) return
    this.setData({progress:'',busy:false})
    this.rebuild()
  },
  retry(e){
    const page=this.results.find(x=>x.id===e.currentTarget.dataset.id)
    if(!this.data.busy && page && page.error) this.beforeRebuild(()=>this.process([page]))
  },
  remove(e){
    if(this.data.busy) return
    this.beforeRebuild(()=>{
      this.results=this.results.filter(x=>x.id!==e.currentTarget.dataset.id)
      this.rebuild()
    })
  },
  preview(e){
    wx.previewImage({current:e.currentTarget.dataset.path,urls:this.results.map(x=>x.path)})
  },
  rebuild(){
    this.sync()
    const pages=this.initial?[{id:'已保存',result:this.initial},...this.results]:this.results
    const {rows,majors,years,stats}=C.merge(pages)
    const year=years.length===1?years[0]:''
    this.edited=false
    this.setData({rows,majors,years,stats,year,major:majors.length===1?majors[0]:'',editor:null,...C.review(rows,year)})
  },
  meta(e){
    const field=e.currentTarget.dataset.field
    const value=e.detail.value.trim()
    this.edited=true
    this.setData({[field]:value,...C.review(this.data.rows,field==='year'?value:this.data.year)})
  },
  edit(e){
    const row=this.data.rows.find(x=>x.id===e.currentTarget.dataset.id)
    this.setData({editor:row?{...row}:{id:0,name:'',term:'',kind:'',code:'',sources:['手填']}})
  },
  field(e){
    const key=e.currentTarget.dataset.field
    const v=e.detail.value
    const value=key==='term'?terms[v]:v
    this.setData({editor:{...this.data.editor,[key]:value}})
  },
  cancel(){this.setData({editor:null})},
  apply(e){
    const row={...this.data.editor,conflict:false}
    let rows=this.data.rows.slice()
    if(e.currentTarget.dataset.remove) rows=rows.filter(r=>r.id!==row.id)
    else {
      row.name=row.name.trim()
      if(!this.data.rows.some(r=>r.id===row.id && r.code===row.code.trim())) row.correction=''
      row.code=row.code.trim()
      row.kind=row.kind.trim()
      if(!row.name || !row.term) return tip('请填写课程名称和学期')
      if(row.id) rows=rows.map(r=>r.id===row.id?row:r)
      else rows.push({...row,id:Math.max(0,...rows.map(r=>r.id))+1})
    }
    this.edited=true
    this.setData({rows,editor:null,...C.review(rows,this.data.year)})
  },
  use(){
    if(this.data.busy) return
    let plan
    try{plan=C.build(this.data.rows,this.data.major,this.data.year)}
    catch(e){return tip(e.message)}
    const send=()=>{
      this.channel.emit('recognized',plan)
      wx.navigateBack()
    }
    if(this.results.some(p=>p.error) || this.data.regular<8) {
      wx.showModal({title:'使用部分培养计划？',content:'当前有 '+this.data.regular+' 个常规学期包含课程。未识别的学期会保留为空，之后可继续补图。',success:r=>{if(r.confirm)send()}})
    } else send()
  }
})
