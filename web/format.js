import {EditorState, StateEffect, StateField, findClusterBreak,Transaction} from '@codemirror/state'
import {calloutAt,calloutChanges} from './callout.js'
import {syntaxTree} from '@codemirror/language'
import {undo, redo, undoDepth, redoDepth, isolateHistory} from '@codemirror/commands'

import {inkById,pair,currentPaint,paintRuns,paintLine} from './paint.js'
const isInk=id=>Object.hasOwn(inkById,id)
const tokens={bold:'**',italic:'*',strike:'~~',inline:'`'}
const nodes={StrongEmphasis:'bold',Emphasis:'italic',Strikethrough:'strike',InlineCode:'inline'}
const prefix={plain:'',bullet:'- ',task:'- [ ] ',quote:'> '}
const arm=StateEffect.define()

// Do not save empty markers when a style is chosen before typing.
const pending=StateField.define({
  create:()=>[],
  update(value,tr){
    for(const e of tr.effects)if(e.is(arm))return e.value
    return tr.docChanged||tr.selection ? [] : value
  }
})
export const formatting=[pending,EditorState.transactionFilter.of(tr=>{
  const styles=tr.startState.field(pending)
  if(!styles.length||!tr.docChanged||!tr.isUserEvent('input'))return tr
  const start=tr.startState.selection.main.head
  const end=tr.newSelection.main.head
  if(end<=start||tr.newDoc.sliceString(start,end).includes('\n'))return tr
  const marks=styles.map(k=>tokens[k]?[tokens[k],tokens[k]]:pair(k))
  const startTag=marks.map(m=>m[0]).join(''),endTag=marks.reverse().map(m=>m[1]).join('')
  return [tr,{sequential:true,changes:[
    {from:start,insert:startTag},
    {from:end,insert:endTag}
  ],selection:{anchor:end+startTag.length}}]
})]

function lineInfo(text){
  const match=/^([ \t]*)(#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> )/.exec(text)
  if(!match)return {kind:'plain',len:0,offset:text.match(/^[ \t]*/)[0].length}
  const [,space,p]=match
  const kind=p[0]==='#'?'h'+(p.length-1):p[0]==='>'?'quote':
    /^\d/.test(p)?'number':p.includes('[')?'task':'bullet'
  return {kind,len:p.length,offset:space.length}
}

function lines(state){
  const {doc}=state,{from,to}=state.selection.main
  const first=doc.lineAt(from).number,last=doc.lineAt(Math.max(from,to-1)).number
  const result=[]
  for(let i=first;i<=last;i++){
    const l=doc.line(i)
    if(first===last||l.text.trim())result.push({...lineInfo(l.text),line:l})
  }
  return result
}

function context(state){
  const {from,to}=state.selection.main
  const found={}
  for(let node=syntaxTree(state).resolveInner(from,1);node;node=node.parent){
    if(node.to<to)continue
    const style=nodes[node.name]
    if(style)found[style]=node
    if(node.name==='Link')found.link=node
  }
  return found
}

export function toolbarState(state){
  const result={undo:undoDepth(state)>0,redo:redoDepth(state)>0}
  const {head}=state.selection.main
  const {kind}=lineInfo(state.doc.lineAt(head).text)
  result.heading=kind.startsWith('h')?kind:'plain'
  result[kind==='quote'&&calloutAt(state,state.doc.lineAt(head).number)?'callout':kind]=true
  for(const key of Object.keys(context(state)))result[key]=true
  const line=state.doc.lineAt(head)
  const paint=currentPaint(line.text,head-line.from)
  result.ink=paint.ink
  result.mark=!!paint.mark
  for(const key of state.field(pending)){
    if(isInk(key))result.ink=key
    else result[key]=true
  }
  return result
}

function commit(view,changes,selection){
  view.dispatch({changes,selection,scrollIntoView:true,userEvent:'format',
    annotations:isolateHistory.of('full')})
  return true
}

function paragraph(view,kind){
  const {state}=view,entries=lines(state)
  const remove=entries.every(l=>l.kind===kind)
  const edits=entries.map(({line,offset,len,kind:old},i)=>{
    const from=line.from+offset
    let insert=kind==='number'? (i+1)+'. ':
      kind.startsWith('h')?'#'.repeat(Number(kind[1]))+' ':prefix[kind]
    if(remove)insert=''
    if(!remove&&kind==='task'&&old==='task')insert=line.text.slice(offset,offset+len)
    return {from,to:from+len,insert}
  })
  const changes=state.changes(edits)
  const {anchor,head}=state.selection.main
  return commit(view,changes,{anchor:changes.mapPos(anchor,1),head:changes.mapPos(head,1)})
}

export function protectedText(state,at){
  for(let n=syntaxTree(state).resolveInner(at,1);n;n=n.parent)
    if(['InlineCode','FencedCode','CodeBlock','Table','URL'].includes(n.name))return true
  return false
}

function paint(view,key){
  const {state}=view,{from,to,empty}=state.selection.main
  const entries=[]
  let allMarked=true
  for(const {line,offset,len} of lines(state)){
    const ignore=i=>protectedText(state,line.from+i)
    if(ignore(0)||ignore(Math.max(0,from-line.from)))continue
    const {runs,spans}=paintRuns(line.text,ignore)
    let a=Math.max(from-line.from,offset+len),b=Math.min(to-line.from,line.length)
    if(empty){
      const run=runs.find(r=>r.from<=a&&a<=r.to)
      if(!run||!(key==='mark'?run.mark:run.ink)){
        const old=state.field(pending).filter(s=>s!=='inline')
        const next=key==='mark'?(old.includes(key)?old.filter(k=>k!==key):[...old,key]):
          [...old.filter(k=>!isInk(k)),...(key==='default'?[]:[key])]
        view.dispatch({effects:arm.of(next)})
        return true
      }
      if(a===run.to&&(key==='mark'||key==='default')){
        const current=spans.findLast(s=>s.start<=a&&s.end>=a&&s.key===(key==='mark'?'mark':run.ink))
        view.dispatch({selection:{anchor:line.from+current.to}})
        return true
      }
      a=run.from;b=run.to
    }
    if(a>=b)continue
    if(runs.some(r=>r.to>a&&r.from<b&&!r.mark))allMarked=false
    entries.push({line,a,b,ignore})
  }
  const edits=[]
  let anchor,head,delta=0
  for(const {line,a,b,ignore} of entries){
    const out=paintLine(line.text,a,b,key,allMarked,ignore)
    if(!out)continue
    anchor??=line.from+delta+out.first
    head=line.from+delta+out.last
    delta+=out.insert.length-line.length
    edits.push({from:line.from,to:line.to,insert:out.insert})
  }
  if(!edits.length)return false
  if(empty)anchor=head=Math.min(head,anchor+from-entries[0].line.from-entries[0].a)
  return commit(view,edits,{anchor,head})
}

function inline(view,key){
  const {state}=view,{from,to,empty}=state.selection.main
  const token=tokens[key],inside=context(state)[key]
  if(inside){
    const start=inside.firstChild?.to??inside.from+token.length
    const end=inside.lastChild?.from??inside.to-token.length
    if(empty&&from===end){
      view.dispatch({selection:{anchor:inside.to}})
      return true
    }
    const changes=state.changes([{from:inside.from,to:start},{from:end,to:inside.to}])
    return commit(view,changes,{anchor:changes.mapPos(from),head:changes.mapPos(to)})
  }
  if(empty){
    const old=state.field(pending)
    const next=old.includes(key)?old.filter(s=>s!==key):key==='inline'?['inline']:
      [...old.filter(s=>s!=='inline'),key]
    view.dispatch({effects:arm.of(next)})
    return true
  }
  // Keep the indentation and list/heading prefix outside inline formatting.
  const edits=[]
  for(const {line,offset,len} of lines(state)){
    const a=Math.max(from,line.from+offset+len), b=Math.min(to,line.to)
    if(b<=a)continue
    const s=state.sliceDoc(a,b)
    if(!s.trim())continue
    const left=a+s.length-s.trimStart().length
    const right=b-s.length+s.trimEnd().length
    const content=state.sliceDoc(left,right)
    const wrapped=content.startsWith(token)&&content.endsWith(token)&&content.length>token.length*2
      && (key!=='italic'||!content.startsWith('**'))
    if(wrapped)edits.push({from:left,to:left+token.length},{from:right-token.length,to:right})
    else edits.push({from:left,insert:token},{from:right,insert:token})
  }
  const changes=state.changes(edits)
  // In a multi-paragraph selection, include both outer markers so a second
  // click can remove them even when the selection began before a list prefix.
  const split=state.doc.lineAt(from).number!==state.doc.lineAt(to).number
  const include=split||edits[0]?.from!==from||edits.at(-1)?.from!==to
  return commit(view,changes,{
    anchor:changes.mapPos(from,include?-1:1),
    head:changes.mapPos(to,include?1:-1)
  })
}

export function linkFields(state){
  const link=context(state).link
  const {from,to}=link||state.selection.main
  const selected=state.sliceDoc(from,to)
  const match=link&&selected.match(/^\[(.*)\]\((.*)\)$/)
  if(match)return {from,to,label:match[1],url:match[2],existing:true}
  return {from,to,label:selected,url:/^https?:\/\/\S+$/i.test(selected)?selected:''}
}

export function setLink(view,{from,to,label,url}){
  if(view.state.readOnly)return false
  const insert=url?'['+label+']('+url+')':label
  return commit(view,{from,to,insert},{anchor:from+insert.length})
}

function insertBlock(view,key){
  const {state}=view
  const {from,to}=state.selection.main
  if(key==='rule'){
    const end=state.doc.lineAt(to).to
    const insert=(end?'\n\n':'')+'---\n\n'
    return commit(view,{from:end,insert},{anchor:end+insert.length})
  }
  const s=state.sliceDoc(from,to)
  const fence='`'.repeat(Math.max(3,...Array.from(s.matchAll(/`+/g),m=>m[0].length+1)))
  const start=(from===state.doc.lineAt(from).from?'':'\n')+fence+'\n'
  const insert=start+s+'\n'+fence+'\n'
  return commit(view,{from,to,insert},{anchor:from+start.length,head:from+start.length+s.length})
}

export function format(view,key){
  if(!view||view.state.readOnly)return false
  if(isInk(key)||key==='default'||key==='mark')return paint(view,key)
  if(key==='callout'){
    const spec=calloutChanges(view.state)
    if(!spec)return false
    return commit(view,spec.changes,spec.selection)
  }
  if(key==='undo')return undo(view)
  if(key==='redo')return redo(view)
  if(key in tokens)return inline(view,key)
  if(key==='code'||key==='rule')return insertBlock(view,key)
  return paragraph(view,key)
}

// Protect hidden HTML markers during ordinary text edits. Source mode omits this filter.
export const paintEditing=EditorState.transactionFilter.of(tr=>{
  if(!tr.docChanged||!(tr.isUserEvent('input')||tr.isUserEvent('delete')))return tr
  const state=tr.startState,doc=state.doc
  let count=0,spec
  tr.changes.iterChanges((a,b,c,d,added)=>{
    if(++count!==1)return
    const originalFrom=a,originalTo=b
    const line=doc.lineAt(a),last=doc.lineAt(b)
    if(!line.text.includes('<')&&!last.text.includes('<'))return
    const parsed=l=>paintRuns(l.text,i=>protectedText(state,l.from+i))
    const left=parsed(line),right=last.number===line.number?left:parsed(last)
    if(!left.markers.length&&!right.markers.length)return
    const insert=added.toString()
    const event=tr.annotation(Transaction.userEvent)
    if(!insert&&line.number===last.number&&state.selection.main.empty){
      // Backspace just outside a styled run must skip its invisible closing tag.
      let x=a-line.from,y=b-line.from
      const back=state.selection.main.head===b
      const marker=left.markers.find(([s,e])=>s<=x&&y<=e)
      if(marker){
        if(back){
          y=marker[0]
          for(const [s,e] of [...left.markers].reverse())if(e===y)y=s
          x=findClusterBreak(line.text,y,false)
        }else{
          x=marker[1]
          for(const [s,e] of left.markers)if(s===x)x=e
          y=findClusterBreak(line.text,x,true)
        }
        a=line.from+x;b=line.from+y
        if(x===y){spec={selection:{anchor:a}};return}
        spec={changes:{from:a,to:b},selection:{anchor:a},userEvent:event}
      }
    }
    const active=(spans,pos)=>spans.filter(s=>s.start<=pos&&pos<=s.end)
    const before=active(left.spans,a-line.from),after=active(right.spans,b-last.from)
    const split=insert.includes('\n')
    let close='',open=''
    for(const s of [...before].reverse()){
      if(!split&&after.includes(s)&&!(insert===''&&a===line.from+s.start&&b===line.from+s.end))continue
      if(a===line.from+s.start)a=line.from+s.from
      else close+=pair(s.key)[1]
    }
    for(const s of [...after].reverse()){
      if(!split&&before.includes(s)&&a>=line.from+s.start)continue
      if(b===last.from+s.end)b=last.from+s.to
      else open=pair(s.key)[0]+open
    }
    if(close||open||a!==originalFrom||b!==originalTo){
      spec={changes:{from:a,to:b,insert:close+insert+open},selection:{anchor:a+close.length+insert.length+open.length},userEvent:event}
    }
  })
  return count===1&&spec?spec:tr
})
