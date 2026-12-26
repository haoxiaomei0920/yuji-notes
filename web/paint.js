// Only recognize the small set of tags written by the toolbar. Never render arbitrary HTML.
export const inks=[
  ['red','朱红','#c33838','#ff9292'],['orange','橙色','#b7530a','#ffb270'],
  ['gold','金棕','#926400','#f5cb65'],['green','绿色','#268143','#7ed897'],
  ['teal','青绿','#08776d','#67d9c8'],['blue','蓝色','#2563c4','#8abaff'],
  ['violet','紫色','#7946c2','#c5a5ff'],['pink','玫红','#b83478','#ff98c8'],
  ['gray','灰色','#646e79','#b4bfc9']
]
export const inkById=Object.fromEntries(inks.map(item=>[item[0],item]))
export function inkStyle(id){
  const ink=inkById[id]
  return ink?{'--ink-day':ink[2],'--ink-night':ink[3]}:undefined
}
export const pair=key=>key==='mark'?['<mark>','</mark>']:
  ['<span style="color:'+inkById[key][2]+'">','</span>']
const tags=new Map([...inks.map(([id])=>[pair(id)[0],id]),['<mark>','mark']])
const tagPattern=/<span style="color:#[0-9a-f]{6}">|<\/?mark>|<\/span>/g

// A run maps a range in the visible text back to its source offsets.
export function paintRuns(text,ignore=()=>false){
  const stack=[],runs=[],markers=[],spans=[]
  let pos=0
  function add(end){
    if(end<=pos)return
    const ink=stack.findLast(s=>s.key!=='mark')?.key
    runs.push({from:pos,to:end,text:text.slice(pos,end),ink,mark:stack.some(s=>s.key==='mark')})
  }
  for(const m of text.matchAll(tagPattern)){
    if(ignore(m.index))continue
    const key=tags.get(m[0]),last=stack.at(-1)
    if(!key&&(!last||pair(last.key)[1]!==m[0]))continue
    add(m.index)
    if(key){
      const span={key,from:m.index,start:m.index+m[0].length}
      spans.push(span)
      stack.push(span)
    }else Object.assign(stack.pop(),{end:m.index,to:m.index+m[0].length})
    pos=m.index+m[0].length
    markers.push([m.index,pos])
  }
  if(stack.length)return {runs:[{from:0,to:text.length,text}],markers:[],spans:[]}
  add(text.length)
  return {runs,markers,spans}
}
export const plainPaint=text=>text.replace(tagPattern,t=>t.startsWith('<span')&&!tags.has(t)?t:'')
export function currentPaint(text,at){
  return paintRuns(text).runs.find(r=>r.from<=at&&r.to>=at)||{}
}
export function paintLine(text,start,end,key,remove=false,ignore){
  const {runs}=paintRuns(text,ignore)
  const chunks=[]
  let first,last
  const append=(value,ink,mark,active)=>{
    if(!value)return
    const previous=chunks.at(-1)
    if(previous&&previous.ink===ink&&previous.mark===mark)previous.parts.push({value,active})
    else chunks.push({ink,mark,parts:[{value,active}]})
  }
  for(const r of runs){
    const a=Math.max(start,r.from),b=Math.min(end,r.to)
    if(a>=b){append(r.text,r.ink,r.mark,false);continue}
    append(text.slice(r.from,a),r.ink,r.mark,false)
    append(text.slice(a,b),key==='mark'?r.ink:key==='default'?undefined:key,key==='mark'?!remove:r.mark,true)
    append(text.slice(b,r.to),r.ink,r.mark,false)
  }
  let insert=''
  for(const {ink,mark,parts} of chunks){
    const styles=[ink,mark&&'mark'].filter(Boolean).map(pair)
    insert+=styles.map(p=>p[0]).join('')
    for(const part of parts){
      if(part.active)first??=insert.length
      insert+=part.value
      if(part.active)last=insert.length
    }
    insert+=styles.reverse().map(p=>p[1]).join('')
  }
  return first==null?null:{insert,first,last}
}

// A block command must not separate a styled phrase from its closing tag.
export function blockPosition(doc,at){
  const line=doc.lineAt(at)
  const pos=at-line.from
  return paintRuns(line.text).spans.some(s=>s.start<=pos&&pos<=s.end)?line.to:at
}
