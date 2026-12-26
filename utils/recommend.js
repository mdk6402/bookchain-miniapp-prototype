// 金额用分，日期为闭区间。每册有独立实物编号。
function money(v) {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(String(v))) throw Error('金额请填非负数，最多两位小数')
  return Math.round(Number(v)*100)
}
function date(v) {
  return /^\d{4}-\d\d-\d\d$/.test(v) && isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v
}
function match(b,q) {
  const from = b.from > q.from ? b.from : q.from
  const to = b.to < q.to ? b.to : q.to
  if (b.owner===q.user || b.status!=='在售' || !b.isbn || !q.ids.includes(b.isbn) ||
      !Number.isSafeInteger(b.price) || b.price<0 || b.price>q.budget || !(b.grade>=q.grade) ||
      ![b.from,b.to,q.from,q.to].every(date) || from>to) return null
  const days = (Date.parse(to)-Date.parse(from))/86400000+1
  const buyer = (b.grade/4 + 1-b.price/Math.max(q.budget,1))/2
  const seller = days/((Date.parse(b.to)-Date.parse(b.from))/86400000+1)
  return {...b,from,to,score:2*buyer*seller/(buyer+seller)}
}
function summary(items) {
  const meetings=[]
  // 对每个卖家、地点按最早截止日取交集内日期
  for (const b of items.slice().sort((a,b)=>a.to.localeCompare(b.to))) {
    let m=meetings.find(x=>x.owner===b.owner && x.location===b.location && x.day>=b.from && x.day<=b.to)
    if (!m) {
      m={owner:b.owner,location:b.location,day:b.to,books:[]}
      meetings.push(m)
    }
    m.books.push(b.id)
  }
  return {items,total:items.reduce((n,b)=>n+b.price,0),score:items.reduce((n,b)=>n+b.score,0),
    sellers:new Set(items.map(b=>b.owner)).size, meetings, singles:meetings.filter(m=>m.books.length===1).length}
}
const cheap=(a,b)=>a.price-b.price || b.score-a.score
const compare=(a,b)=>a.sellers-b.sellers || a.singles-b.singles || a.total-b.total || b.score-a.score
function recommend(stock,q,locked=[]) {
  const ids=[...new Set(q.ids)]
  const used=new Set()
  const valid=stock.map(b=>match(b,q)).filter(b=>{
    if (!b || used.has(b.id)) return false
    used.add(b.id)
    return true
  })
  const fixed=locked.map(id=>valid.find(b=>b.id===id))
  if (fixed.some(b=>!b) || new Set(fixed.map(b=>b.isbn)).size!==fixed.length ||
      summary(fixed).total>q.budget) throw Error('请先核对保留项或预算')
  const groups=ids.filter(id=>!fixed.some(b=>b.isbn===id))
    .map(id=>valid.filter(b=>b.isbn===id).sort(cheap)).filter(g=>g.length).sort((a,b)=>cheap(a[0],b[0]))
  // 先最大化可负担册数，固定同一书目，再比较四种策略。
  let min=summary(fixed).total
  const target=groups.filter(g=>{
    if (min+g[0].price>q.budget) return false
    min+=g[0].price
    return true
  })
  const single=summary(fixed.concat(target.map(g=>g[0])))
  const cap=Math.min(q.budget,min+q.extra)
  function greedy(coverage) {
    const items=fixed.slice()
    let left=cap-min
    let rest=target.slice()
    while (rest.length) {
      const options=new Map()
      for (const g of rest) for (const b of g) {
        const cost=b.price-g[0].price
        if (cost>left) continue
        const key=coverage?b.owner:b.id
        if (!options.has(key)) options.set(key,new Map())
        const byBook=options.get(key)
        if (!byBook.has(b.isbn)) byBook.set(b.isbn,{b,cost})
      }
      const bundles=Array.from(options.values()).map(map=>{
        let budget=left
        return Array.from(map.values()).sort((a,b)=>a.cost-b.cost).filter(x=>{
          if (budget<x.cost) return false
          budget-=x.cost
          return true
        })
      })
      const pick=bundles.sort((a,b)=>b.length-a.length || (coverage?
        a.reduce((n,x)=>n+x.cost,0)-b.reduce((n,x)=>n+x.cost,0):b[0].b.score-a[0].b.score))[0]
      for (const x of pick) {
        items.push(x.b)
        left-=x.cost
        rest=rest.filter(g=>g[0].isbn!==x.b.isbn)
      }
    }
    return summary(items)
  }
  const mutual=greedy(false), cover=greedy(true)
  let combo=[single,cover,mutual].sort(compare)[0]
  const exact=target.length<=12 && target.reduce((n,g)=>n*g.length,1)<=50000
  function visit(i,items,left) {
    if (i===target.length) {
      const s=summary(items)
      if (compare(s,combo)<0) combo=s
      return
    }
    for (const b of target[i]) {
      const delta=b.price-target[i][0].price
      if (delta>left) break
      visit(i+1,items.concat(b),left-delta)
    }
  }
  if (exact) visit(0,fixed,cap-min)
  else for (const owner of new Set(valid.map(b=>b.owner))) {
    const next=summary(combo.items.map(b=>{
      if (locked.includes(b.id)) return b
      return valid.filter(x=>x.owner===owner && x.isbn===b.isbn).sort(cheap)[0] || b
    }))
    if (next.total<=cap && compare(next,combo)<0) combo=next
  }
  return {single,mutual,cover,combo,exact,missing:ids.filter(id=>!single.items.some(b=>b.isbn===id))}
}
function reference(book,stock,sales,now=Date.now()) {
  const asks=stock.filter(b=>b.status==='在售' && !b.heldBy && b.isbn===book.isbn).map(b=>b.price)
  const sample=sales.filter(s=>s.isbn===book.isbn && s.complete && s.confirmed &&
    Number.isSafeInteger(s.paid) && s.paid>=0 && s.time<=now && now-s.time<=365*86400000)
    .map(s=>({...s,w:1/((1+Math.abs(s.grade-book.grade))*(1+(now-s.time)/7776000000))}))
    .sort((a,b)=>a.paid-b.paid)
  const result={asks,n:sample.length}
  if (sample.length<3 || !book.complete) return result
  const weight=sample.reduce((n,s)=>n+s.w,0)
  result.range=[.25,.5,.75].map(p=>{
    let sum=0
    return sample.find(s=>(sum+=s.w)>=weight*p).paid
  })
  return result
}
module.exports={money,date,match,recommend,reference}
