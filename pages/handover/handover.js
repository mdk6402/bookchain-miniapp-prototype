const D=require('../../utils/e3/demo')
Page({
  data:{scenes:D.scenarios,v:null,message:''},
  onLoad(query={}){
    if(query.from==='market'){
      this.getOpenerEventChannel().on('plan',input=>{
        this.plan=input
        this.setData({scenes:['当前组合',...D.scenarios]})
        this.start('当前组合')
      })
    }else this.start(D.scenarios[0])
  },
  start(kind){
    this.session=D.seed(kind,kind==='当前组合'?this.plan:null)
    this.setData({v:D.view(this.session),message:'',error:false,location:this.session.location||'图文信息中心'})
  },
  select(e){this.start(this.data.scenes[e.detail.value])},
  reset(){this.start(this.session.kind)},
  run(e){
    const {op,side,value,id}=e.currentTarget.dataset
    const arg=op==='验书'?{order:id,result:value}:op==='预约'?{id,action:value}:value
    const r=D.step(this.session,op,side,arg)
    this.session=r.d
    this.setData({v:D.view(r.d),message:r.message,error:!!r.error})
    if(r.error)wx.showToast({title:r.message,icon:'none',duration:2200})
  }
})
