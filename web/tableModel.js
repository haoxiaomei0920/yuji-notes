import {blockPosition} from './paint.js'
import {markdownLanguage} from '@codemirror/lang-markdown'

const rules={left:'---',center:':---:',right:'---:'}
export function grid(rows=3,cols=3){
  return {cells:Array.from({length:rows},()=>Array(cols).fill('')),align:Array(cols).fill('left')}
}
export function fromTSV(text){
  const data=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(row=>row.split('\t'))
  const cols=data.reduce((n,row)=>Math.max(n,row.length),1)
  return {cells:data.map(row=>[...row,...Array(cols-row.length).fill('')]),align:Array(cols).fill('left')}
}
export function pasteGrid(table,block,r,c){
  const width=Math.max(table.align.length,c+block.align.length)
  const height=Math.max(table.cells.length,r+block.cells.length)
  const result=grid(height,width)
  table.align.forEach((a,i)=>result.align[i]=a)
  table.cells.forEach((row,i)=>row.forEach((v,j)=>result.cells[i][j]=v))
  block.cells.forEach((row,i)=>row.forEach((v,j)=>result.cells[i+r][j+c]=v))
  return result
}
function split(line){
  const text=line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'')
  return text.split(/(?<!\\)\|/).map(s=>s.trim().replaceAll('\\|','|').replaceAll('&#92;','\\'))
}
export function tableBlocks(body){
  if(!body.includes('|'))return []
  const result=[]
  for(let node=markdownLanguage.parser.parse(body).topNode.firstChild;node;node=node.nextSibling){
    if(node.name!=='Table')continue
    const {from,to}=node,raw=body.slice(from,to),lines=raw.split('\n')
    const rules=split(lines.splice(1,1)[0])
    if(!rules.every(s=>/^:?-+:?$/.test(s)))continue
    const align=rules.map(s=>s.endsWith(':')?s.startsWith(':')?'center':'right':'left')
    const cells=lines.map(split)
    if(cells.some(row=>row.length>align.length))continue
    for(const row of cells)while(row.length<align.length)row.push('')
    result.push({from,to,raw,table:{cells,align}})
  }
  return result
}
export function readableTables(body){
  let start=0,text=''
  for(const {from,to,table} of tableBlocks(body)){
    text+=body.slice(start,from)+table.cells.map(row=>row.join(' ')).join('\n')
    start=to
  }
  return text+body.slice(start)
}
export function tableText({cells,align}){
  const line=row=>'| '+row.join(' | ')+' |'
  const lines=cells.map(row=>line(row.map(s=>s.trim().replace(/\\(?=\||$)/g,'&#92;').replaceAll('|','\\|'))))
  lines.splice(1,0,line(align.map(a=>rules[a])))
  return lines.join('\n')
}
export function tableEdit(state,existing,table){
  if(existing){
    const {from,to,raw}=existing
    if(state.doc.sliceString(from,to)!==raw)throw Error('笔记内容已改变，请重新打开表格')
    return {from,to,insert:table?tableText(table):''}
  }
  const {doc}=state,{from,to,empty}=state.selection.main
  const at=empty?blockPosition(doc,from):doc.lineAt(to-1).to
  const prefix=doc.lineAt(at).from===at?'':'\n\n'
  const insert=prefix+tableText(table)+(doc.lineAt(at).to===at&&at<doc.length?'\n':'\n\n')
  const proposed=doc.sliceString(0,at)+insert+doc.sliceString(at)
  if(!tableBlocks(proposed).some(b=>b.from===at+prefix.length))
    throw Error('请在代码块和表格外的独立段落插入表格')
  return {from:at,to:at,insert}
}
