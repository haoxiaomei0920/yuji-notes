import {syntaxTree} from '@codemirror/language'

const header=/^> ?\[!TIP\][ \t]*$/i
const quoted=/^>(?: |$)/

function inCode(state,pos){
  for(let n=syntaxTree(state).resolveInner(pos,1);n;n=n.parent){
    if(n.name==='FencedCode'||n.name==='CodeBlock')return true
  }
  return false
}

// Use explicit quote markers only. Markdown permits lazy continuation lines,
// which can otherwise absorb an unrelated paragraph when removing a callout.
export function calloutAt(state,number){
  const doc=state.doc
  let first=number
  while(first>0){
    const line=doc.line(first)
    if(!quoted.test(line.text))return null
    if(header.test(line.text))break
    first--
  }
  if(!first||inCode(state,doc.line(first).from))return null
  let last=number
  while(last<doc.lines){
    const next=doc.line(last+1).text
    if(!quoted.test(next)||header.test(next))break
    last++
  }
  return {first,last}
}

export function calloutChanges(state){
  const {doc}=state
  const {from,to,anchor,head}=state.selection.main
  const start=doc.lineAt(from).number
  const end=doc.lineAt(Math.max(from,to-1)).number
  const range=calloutAt(state,start)
  const edits=[]
  if(range&&end<=range.last){
    const title=doc.line(range.first)
    edits.push({from:title.from,to:range.first===range.last?title.to:title.to+1})
    for(let i=range.first+1;i<=range.last;i++){
      const line=doc.line(i)
      edits.push({from:line.from,to:line.from+(line.text.startsWith('> ')?2:1)})
    }
  }else{
    for(let i=start;i<=end;i++){
      const line=doc.line(i)
      if(inCode(state,line.from))return null
      edits.push({from:line.from,insert:i===start?'> [!TIP]\n> ':'> '})
    }
    // Do not absorb an adjacent ordinary quote into the new callout.
    if(end<doc.lines&&quoted.test(doc.line(end+1).text)){
      edits.push({from:doc.line(end+1).from,insert:'\n'})
    }
  }
  const changes=state.changes(edits)
  const map=pos=>changes.mapPos(pos,pos===to&&to>doc.line(end).to?-1:1)
  return {changes,selection:{anchor:map(anchor),head:map(head)}}
}
