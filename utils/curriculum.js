const {terms}=require('./plan')
const {termLabels,suggest}=require('./portrait')
const semesters=terms.filter(t=>t[0]!=='夏')
function termOf(raw) {
  const t=String(raw||'').replace(/\s/g,'').replace(/[一二三四五六七八]/g,n=>String('一二三四五六七八'.indexOf(n)+1))
  if (terms.includes(t)) return t
  let m=t.match(/^第?([1-8])(?:学期)?$/)
  if (m) return semesters[Number(m[1])-1]
  m=t.match(/^(?:大|第)?([1-4])(?:学年|年级)?(上|下|秋|春|夏)(?:季)?(?:学期)?$/)
  if (!m) return ''
  const term=({上:'秋',下:'春'}[m[2]]||m[2])+m[1]
  return terms.includes(term)?term:''
}
const {cleanName,nameKey,cleanCode}=require('./courseText')
function by(items,key) {
  const groups=new Map()
  for(const item of items){
    const k=key(item)
    if(!groups.has(k)) groups.set(k,[])
    groups.get(k).push(item)
  }
  return groups
}
// 只从本批不同代码推断常见数字位数，按字母前缀独立计数，不依赖内置课程库。
function codeFormats(items) {
  const formats=new Map()
  const parts=[...new Set(items.map(i=>i.code))].map(c=>c.match(/^([A-Za-z]*)(\d+)$/)).filter(Boolean)
  for(const [prefix,list] of by(parts,m=>m[1])){
    for(const [length,forms] of by(list,m=>m[2].length)){
      if(forms.length>=5 && forms.length>=list.length*0.8) formats.set(prefix,length)
    }
  }
  return formats
}
function typical(code,formats) {
  const m=code.match(/^([A-Za-z]*)(\d+)$/)
  return !!m && formats.get(m[1])===m[2].length
}
function likelyMisread(raw,full) {
  // 同一数字连写时漏读一位，或数字区出现常见形似字母。
  if(full.length===raw.length+1) {
    for(let i=1;i<full.length;i++) {
      if(/\d/.test(full[i]) && full[i]===full[i-1] && full.slice(0,i)+full.slice(i+1)===raw) return true
    }
  }
  if(raw.length!==full.length) return false
  const substitutions={O:'0',o:'0',I:'1',l:'1',S:'5',B:'8'}
  let edits=0
  for(let i=0;i<raw.length;i++){
    if(raw[i]===full[i]) continue
    if(substitutions[raw[i]]!==full[i]) return false
    edits++
  }
  return edits===1
}
function merge(pages) {
  const rows=[], majors=new Set(), years=new Set(), inputs=[]
  for(const page of pages) {
    const data=page.result
    if(!data) continue
    if(data.major) majors.add(data.major)
    if(data.year) years.add(data.year)
    for(const c of data.courses) {
      inputs.push({source:page.id,raw:c,name:cleanName(c.name),term:termOf(c.term),code:cleanCode(c.code)})
    }
  }
  const formats=codeFormats(inputs)
  const owners=by(inputs,i=>i.code)
  // 名称或学期未知时保留每一行，避免把不同的未识别学期合并。
  const key=i=>i.name && i.term ? JSON.stringify([nameKey(i.name),i.term]) : i
  for(const group of by(inputs,key).values()){
    const known=[...new Set(group.map(i=>i.code).filter(Boolean))]
    const regular=known.filter(c=>typical(c,formats))
    const target=regular.length===1?regular[0]:''
    const sameCourse=target && owners.get(target).every(i=>key(i)===key(group[0]))
    for(const i of group){
      if(i.source==='已保存' || !i.term || !i.name) continue
      if(sameCourse && known.length===2 && i.code && likelyMisread(i.code,target) &&
          owners.get(i.code).every(x=>key(x)===key(i)) &&
          group.some(x=>x.source!==i.source && x.code===target) &&
          !group.some(x=>x.source===i.source && x.code===target)) {
        i.code=target
      }
    }
    const codes=[...new Set(group.map(i=>i.code).filter(Boolean))]
    for(const [code,entries] of by(group,i=>i.code || (codes.length===1?codes[0]:''))){
      const first=entries[0]
      const kinds=[...new Set(entries.map(i=>i.raw.kind||'').filter(Boolean))]
      const hints=entries.filter(i=>(i.raw.code||'')!==code).map(i=>'来源 '+i.source+' · '+(i.raw.code||'缺码')+' → '+code)
      const variants=[...new Set(entries.map(i=>i.raw.name).filter(n=>n!==first.name))]
      const m=code.match(/^([A-Za-z]*)(\d+)$/)
      const unusual=m && formats.has(m[1]) && !typical(code,formats)
      const reasons=[]
      if(codes.length>1) reasons.push('同名同学期代码不同')
      if(kinds.length>1) reasons.push('课程性质不同')
      if(unusual) reasons.push('代码位数异常')
      rows.push({id:rows.length+1,name:first.name,code,term:first.term,rawTerm:first.raw.term,
        kind:kinds[0]||'',sources:[...new Set(entries.map(i=>i.source))],reasons,
        originalNames:variants.join(' / '),correction:hints.join('；')})
    }
  }
  for(const row of rows){
    if(rows.some(x=>x!==row && ((row.code && row.code===x.code) ||
        (nameKey(row.name)===nameKey(x.name) && (!x.term || !row.term))))) row.reasons.push('同码或学期不明')
    row.conflict=row.reasons.length>0
    row.reason=row.reasons.join('、')
  }
  return {rows,majors:Array.from(majors),years:Array.from(years),
    stats:{raw:inputs.length,cleaned:inputs.filter(i=>i.raw.name!==i.name).length,
      merged:inputs.length-rows.length,corrected:rows.filter(r=>r.correction).length}}
}
function review(rows,year) {
  const groups=terms.concat('').map((term,i)=>({
    label:termLabels[i]||'学期待确认',term,rows:rows.filter(r=>r.term===term)
  }))
  const regular=groups.filter(g=>g.term && g.term[0]!=='夏' && g.rows.length).length
  const counts=[1,2,3,4].map(n=>rows.filter(r=>r.term[1]===String(n)).length)
  const current=year?suggest(year):''
  return {groups,counts,regular,current:current?termLabels[terms.indexOf(current)]:'',
    currentCount:rows.filter(r=>current && r.term===current).length,
    pending:rows.filter(r=>!r.term || r.conflict || !r.name.trim()).length}
}
function build(rows,major,year) {
  if (!major.trim() || !/^(19|20)\d{2}$/.test(year)) throw Error('请补全专业和入学年份')
  if (!rows.length || review(rows,year).pending) throw Error('请核对学期和冲突项')
  const seen=new Set()
  const courses=rows.map(r=>{
    const key=r.term+'|'+nameKey(r.name)
    if (seen.has(key)) throw Error('同学期课程重名，请修正或删除重复行')
    seen.add(key)
    return {name:r.name.trim(),term:r.term,kind:r.kind,source:r.sources.join('、'),
      originalCode:r.code,code:'user:'+key+'|'+r.code,group:''}
  })
  return {major:major.trim(),year,courses}
}
module.exports={termOf,merge,review,build}
