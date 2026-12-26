'use strict'
// 分区容量按同一时刻的在场人数估计，时间均为同日分钟，左闭右开。
const zones=[
  {id:'东区',landmark:'东侧长椅',visible:['南区'],capacity:8,open:true},
  {id:'南区',landmark:'南门公告栏',visible:['东区'],capacity:6,open:true},
  {id:'西区',landmark:'西侧廊柱',visible:[],capacity:4,open:true}
]
const palette=[
  ['★','星星','37','#2255a3'],['▲','三角','82','#9c402a'],['●','圆形','54','#216b55'],
  ['◆','菱形','16','#6d4696'],['✚','十字','29','#8b4617'],['■','方块','65','#005e77'],
  ['★','星星','73','#9c402a'],['▲','三角','28','#2255a3']
].map(([shape,name,num,color])=>({shape,name,num,color}))
const same=(a,b)=>a.shape===b.shape || a.name===b.name
function forbidden(a,b){
  return same(a,b) && (a.num===b.num || a.num===b.num.split('').reverse().join(''))
}
// 未采集辨认数据。先以轮廓、数字和颜色差异作可替换的模拟评分。
function distance(a,b){
  if(forbidden(a,b))return -1
  return (same(a,b)?0:6)+(a.num[0]!==b.num[0]?2:0)+(a.num[1]!==b.num[1]?2:0)+
    (!a.num.split('').some(n=>b.num.includes(n))?2:0)+(a.color===b.color?0:1)
}
function allocate(events,areas=zones,library=palette,score=distance){
  const byArea=new Map(areas.map(z=>[z.id,z])), ids=new Set(), mids=new Set()
  const rows=events.map(e=>{
    const z=byArea.get(e.zone)
    if(!z||!e.id||ids.has(e.id)||!e.meetings.length)throw Error('未知分区或场次重复、为空')
    ids.add(e.id)
    const suffixes=new Set(), early=e.early??5, wait=e.wait??10
    const sorted=e.meetings.slice().sort((a,b)=>a.start-b.start)
    for(const m of sorted){
      if(!m.id||mids.has(m.id)||![early,wait,m.start,m.end].every(v=>Number.isInteger(v)&&v>=0)||m.end<=m.start)
        throw Error('约见编号或时段错误')
      mids.add(m.id)
      if(m.suffix){
        if(suffixes.has(m.suffix))throw Error('重复子编号')
        suffixes.add(m.suffix)
      }
    }
    let n=0
    const meetings=sorted.map(m=>{
      let suffix=m.suffix
      if(!suffix){
        do{suffix=String(++n).padStart(2,'0')}while(suffixes.has(suffix))
        suffixes.add(suffix)
      }
      return {id:m.id,start:m.start,end:m.end,suffix}
    })
    return {id:e.id,zone:z.id,landmark:z.landmark,day:e.day,meetings,sign:e.fixed||null,
      start:sorted[0].start-early,end:Math.max(...sorted.map(m=>m.end))+wait,early,wait,
      near:[],reason:''}
  })
  const concurrent=(a,b)=>a.day===b.day && a.start<b.end && b.start<a.end
  for(const a of rows)for(const b of rows){
    if(a===b||!concurrent(a,b))continue
    if(a.zone===b.zone||byArea.get(a.zone).visible.includes(b.zone)||byArea.get(b.zone).visible.includes(a.zone))
      a.near.push(b.id)
  }
  const placed=[]
  const order=rows.slice().sort((a,b)=>Number(!!b.sign)-Number(!!a.sign)||b.near.length-a.near.length||a.id.localeCompare(b.id))
  for(const row of order){
    const area=byArea.get(row.zone)
    const neighbors=placed.filter(r=>row.near.includes(r.id))
    const changes=[]
    for(const r of placed.concat(row).filter(r=>r.zone===row.zone&&concurrent(row,r))){
      changes.push([r.start,1],[r.end,-1])
      for(const m of r.meetings)changes.push([m.start-r.early,1],[m.end+r.wait,-1])
    }
    let people=0
    const full=changes.sort((x,y)=>x[0]-y[0]||x[1]-y[1]).some(([,delta])=>(people+=delta)>area.capacity)
    const candidates=(row.sign?[row.sign]:library).filter(s=>neighbors.every(r=>!forbidden(r.sign,s)))
    const minDiff=s=>Math.min(...neighbors.map(r=>score(s,r.sign)))
    const best=candidates.sort((a,b)=>minDiff(b)-minDiff(a))[0]
    const why=!area.open?'分区暂不可通行':full?'容量不足':!best?'可辨标识不足':''
    if(why){
      if(row.sign)throw Error('已确认场次冲突，保留原标识，请人工复核')
      row.reason=why+'，请错峰或换区，换区后需复核步行时间并重新确认'
      continue
    }
    row.sign={...best}
    placed.push(row)
  }
  return rows
}
function publicCard(row,minute,suffix){
  if(!row.sign||minute<row.start||minute>=row.end)return null
  const m=row.meetings.find(x=>x.suffix===suffix)
  if(suffix && (!m||minute<m.start-row.early||minute>=m.end+row.wait))return null
  return {zone:row.zone,landmark:row.landmark,...row.sign,suffix:suffix||''}
}
module.exports={zones,palette,allocate,forbidden,distance,publicCard}
