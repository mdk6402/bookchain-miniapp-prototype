const {nameKey}=require('./courseText')
const {plan,terms}=require('./plan')

const tracks=['all','2025','2026','','custom']
const versions=['网络工程 · 截图全表','网络工程 · 模拟 A 组','网络工程 · 模拟 B 组','不使用培养计划','我的截图计划']
const termLabels=terms.map(t=>'大'+'一二三四'[Number(t[1])-1]+' · '+t[0]+(t[0]==='夏'?'季实践':'季学期'))
function suggest(year,now=new Date()) {
  const m=now.getMonth()+1
  const n=now.getFullYear()-Number(year)+(m>=9?1:0)
  return (m>=9||m===1?'秋':m>=7?'夏':'春')+Math.max(1,Math.min(4,n))
}
function period({year,term,track,major}) {return (track==='custom'?'custom:'+major+':':'')+(year||'unknown')+'-'+term}
function candidates(p,list) {
  if (!p.track) return []
  const done=p.completed||[]
  return plan(p.track,p.customPlan).find(g=>g.term===p.term).courses.map(c=>{
    const selected=list.some(x=>nameKey(x.name)===nameKey(c.name))
    const optional=p.track==='custom'?(!/必修/.test(c.kind)||/选修|任选/.test(c.kind)):!!c.group || ['写作与沟通','大学语文'].includes(c.name)
    const kind=p.track==='custom'?(c.kind||'性质待核对'):c.group || (optional?'任选':'计划课程')
    return {...c,displayCode:p.track==='custom'?(c.originalCode||'无代码'):c.code,selected,optional,kind,completed:done.includes(c.code)}
  })
}
// 计划课程代码不同于教务课程序号。计划不提供教学班和时间。
function fromPlan(c) {
  return {id:'plan_'+c.code,planCode:c.code,displayPlanCode:c.displayCode,name:c.name,code:'',section:'',slots:'',origin:'培养计划'}
}
function portrait(p,list,audit) {
  const groups=p.track?plan(p.track,p.customPlan):[]
  const idx=terms.indexOf(p.term)
  const completed=p.completed||[]
  const current=candidates(p,list)
  const matched=current.filter(c=>c.selected)
  const next=groups.slice(idx+1).find(g=>g.term[0]!=='夏' && g.courses.some(c=>!completed.includes(c.code)))
  const upcoming=next?next.courses.filter(c=>!completed.includes(c.code)):[]
  const priority=upcoming.filter(c=>p.follow.includes(c.name))
  const pending=upcoming.filter(c=>!p.follow.includes(c.name))
  const tags=[]
  if (p.graduate) tags.push('即将毕业')
  if (p.interest && p.tag) tags.push('兴趣 · '+p.tag)
  if (p.follow.length) tags.push('关注 '+p.follow.length+' 门')
  if (audit.keep.length) tags.push('建议保留 '+audit.keep.length+' 版')
  return {
    title:[p.year?p.year+' 级':'',p.major,p.track?termLabels[idx]:''].filter(Boolean).join(' · ') || '尚未填写学习信息',
    version:versions[tracks.indexOf(p.track)], tags, total:groups.reduce((n,g)=>n+g.courses.length,0),
    planned:current.length, matched:matched.length, extra:list.filter(x=>!current.some(c=>nameKey(c.name)===nameKey(x.name))).length,
    confirmed:list.length, done:groups.reduce((n,g)=>n+g.courses.filter(c=>completed.includes(c.code)).length,0), timed:list.filter(c=>c.slots).length,
    missing:audit.missing.length, review:audit.review.length, held:audit.resolved.filter(x=>x.held).length,
    nextTerm:next?termLabels[terms.indexOf(next.term)]:'',
    preview:priority.concat(pending).map(c=>(p.follow.includes(c.name)?'★ ':'')+c.name).join('、')
  }
}
module.exports={tracks,versions,termLabels,suggest,period,candidates,fromPlan,portrait}
