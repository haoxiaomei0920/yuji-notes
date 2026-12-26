import React from 'react'
import {createRoot} from 'react-dom/client'
import {Network,Maximize2,Trash2} from 'lucide-react'
import {StateField,EditorState} from '@codemirror/state'
import {EditorView,WidgetType,Decoration} from '@codemirror/view'
import {tableBlocks} from './tableModel.js'
import {TablePreview} from './Table'
import {inkStyle} from './paint'
import {mapBlocks,mapTopics} from './mindmap'

export const branches=['#2f9b87','#658cdc','#cd8b46','#977acb','#cb748c','#6d9c56']

// Show the first two levels at a legible size. Deep or folded branches carry
// a count, while the editor always receives the entire original tree.
function Diagram({root,layout}){
  const row=layout==='row'
  const nodes=[],paths=[],columns=[0,0,0]
  const gap=row?12:9
  function measure(node,level,color){
    const children=node.expanded===false?[]:(node.children||[]).slice(0,[4,2,0][level])
      .map((n,i)=>measure(n,level+1,color||branches[i]))
    const limit=level===0?10:8
    const chars=[...node.topic.replace(/\s+/g,' ')]
    let label=chars.length>limit?chars.slice(0,limit-1).join('')+'…':chars.join('')
    const more=(node.children?.length||0)-children.length
    if(more>0)label+=' +'+more
    const w=Math.max(62,[...label].reduce((a,c)=>a+(c.charCodeAt(0)>255?1:.66),0)*(level===0?16:14)+25)
    const h=[42,33,28][level]
    columns[level]=Math.max(columns[level],row?h:w)
    const span=children.reduce((n,c)=>n+c.size+gap,0)-gap
    return {id:node.id,ink:node.ink,important:node.important,label,w,h,level,color,children,span,size:Math.max(row?w:h,span)}
  }
  const tree=measure(root,0)
  function draw({id,ink,important,label,w,h,level,color,children,span},offset,center,parent){
    const x=row?center:offset+w/2,y=row?offset+h/2:center
    if(parent){
      const x1=row?parent.x:parent.x+parent.w/2,y1=row?parent.y+parent.h/2:parent.y
      const x2=row?x:x-w/2,y2=row?y-h/2:y
      const mid=row?(y1+y2)/2:(x1+x2)/2
      const curve=row?[x1,mid,x2,mid]:[mid,y1,mid,y2]
      paths.push(<path key={id} d={'M'+x1+' '+y1+' C'+[...curve,x2,y2].join(' ')}
        fill="none" stroke={color} strokeWidth="1.8" opacity=".78"/>)
    }
    nodes.push(<g key={id} transform={'translate('+x+','+y+')'}>
      <rect x={-w/2} y={-h/2} width={w} height={h} rx={level===0?12:8}
        fill={important?'var(--mark-bg)':level===0&&!ink?'var(--accent)':'var(--paper)'} stroke={color||'var(--accent)'} strokeOpacity={level===1?.74:.4}/>
      <text textAnchor="middle" y="0.35em" fontSize={level===0?15:13} fontWeight={level===2?400:600}
        className={ink?'ink-text':''} style={inkStyle(ink)} fill={ink?'currentColor':level===0&&!important?'#fff':'var(--body)'}>{label}</text>
    </g>)
    let start=center-span/2
    for(const child of children){
      draw(child,offset+columns[level]+(row?40:70),start+child.size/2,{x,y,w,h})
      start+=child.size+gap
    }
  }
  draw(tree,0,tree.size/2)
  const length=columns.filter(Boolean).reduce((n,c)=>n+c+(row?40:70),0)-(row?40:70)
  const width=(row?tree.size:length)+28,height=(row?length:tree.size)+24
  return <svg className="map-svg" viewBox={[-14,-12,width,height].join(' ')}
    style={{maxWidth:width+'px',height:Math.max(120,Math.min(300,height))+'px'}} aria-label={root.topic}>
    {paths}{nodes}
  </svg>
}

function Preview({map,open,remove,readonly}){
  return <>
    <div className="map-caption"><Network/>思维导图<span>{mapTopics(map.root).length} 个节点</span>
      {!readonly&&<><button onClick={open} aria-label="编辑思维导图"><Maximize2/>编辑</button>
        <button onClick={remove} title="删除导图" aria-label="删除导图"><Trash2/></button></>}
    </div>
    <button disabled={readonly} className="map-thumb" aria-label={'打开导图 '+map.root.topic} onClick={open}>
      <Diagram root={map.root} layout={map.layout}/>
    </button>
  </>
}

class BlockWidget extends WidgetType{
  constructor(block,latest){super();this.block=block;this.latest=latest}
  eq(other){return this.block.raw===other.block.raw&&this.block.from===other.block.from}
  get estimatedHeight(){return 248}
  toDOM(view){
    const el=document.createElement('div')
    el.className='map-preview'
    el.contentEditable='false'
    const root=createRoot(el)
    el.cleanup=()=>root.unmount()
    if(this.block.table){
      el.className='map-preview grid-preview'
      root.render(<TablePreview table={this.block.table} readonly={view.state.readOnly} open={(r,c)=>
        this.latest.current.actions.dialog({type:'table',view,block:this.block,r,c})}/>)
      return el
    }
    const open=(remove=false)=>this.latest.current.actions.openMind(view,this.block,remove)
    root.render(<Preview map={this.block.map} readonly={view.state.readOnly}
      open={()=>open()} remove={()=>open(true)}/>)
    return el
  }
  destroy(el){queueMicrotask(()=>el.cleanup?.())}
  ignoreEvent(){return true}
}

export function previews(latest){
  function build(state){
    const body=state.doc.toString()
    const blocks=[...mapBlocks(body).filter(b=>b.map),...tableBlocks(body)].sort((a,b)=>a.from-b.from)
    const ranges=blocks.map(b=>Decoration.replace({block:true,widget:new BlockWidget(b,latest)}).range(b.from,b.to))
    return {blocks,decos:Decoration.set(ranges)}
  }
  const field=StateField.define({
    create:build,
    update:(old,tr)=>tr.docChanged?build(tr.state):old,
    provide:f=>[
      EditorView.decorations.from(f,x=>x.decos),
      EditorView.atomicRanges.of(v=>v.state.field(f).decos)
    ]
  })
  const protect=EditorState.changeFilter.of(tr=>{
    if(!tr.docChanged||tr.isUserEvent('mindmap')||tr.isUserEvent('table')||tr.isUserEvent('undo')||tr.isUserEvent('redo'))return true
    const {blocks}=tr.startState.field(field)
    let ok=true
    tr.changes.iterChangedRanges((a,b,c,d)=>{
      for(const m of blocks){
        if(a<=m.from&&b>=m.to)continue
        if(a<m.to&&b>m.from)ok=false
        if(b===m.from&&tr.newDoc.lineAt(d).from!==d)ok=false
        if(a===m.to&&tr.newDoc.lineAt(c).to!==c)ok=false
      }
    })
    return ok
  })
  return [field,protect]
}
