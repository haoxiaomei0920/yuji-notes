import {inkById,blockPosition} from './paint.js'
import {markdownLanguage} from '@codemirror/lang-markdown'

const fence='```yuji-mindmap'
const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(36)).join('')
const validId=s=>typeof s==='string'&&/^[a-z0-9_-]{1,80}$/i.test(s)
export const limits={nodes:600,depth:32,topic:2000,characters:1000000}

// Store a small versioned tree, never arbitrary rendering options or HTML.
export function cleanTree(node,override){
  const used=new Set()
  function visit(n,depth){
    if(depth>limits.depth||used.size>=limits.nodes)throw Error('最多支持 600 个节点和 32 层分支')
    if(!n||!validId(n.id)||used.has(n.id)||typeof n.topic!=='string'||
      (n.children!==undefined&&!Array.isArray(n.children)))throw Error('导图节点格式无效')
    used.add(n.id)
    const topic=override?.id===n.id?override.topic:n.topic
    if(topic.length>limits.topic)throw Error('单个节点不能超过 2000 个字符')
    const out={id:n.id,topic}
    const {ink,important}=n.metadata??n
    if(typeof ink==='string'&&Object.hasOwn(inkById,ink))out.ink=ink
    if(important===true)out.important=true
    if(n.children?.length){
      out.children=n.children.map(c=>visit(c,depth+1))
      if(n.expanded===false&&depth>0)out.expanded=false
    }
    return out
  }
  return visit(node,0)
}

// Older maps stored a side on each branch. Keep their order and lay them out to the right.
function normalizeMap(map){
  if(map.version!==1||!validId(map.id))throw Error('不支持的导图版本')
  return {version:1,id:map.id,layout:map.layout==='row'?'row':'right',root:cleanTree(map.root)}
}
export function encodeMap(map){
  const json=JSON.stringify(normalizeMap(map))
  if(json.length>limits.characters)throw Error('导图数据超过大小限制')
  return fence+'\n'+json+'\n```'
}

export function decodeMap(raw){
  if(raw.length>limits.characters+64)throw Error('导图太大')
  const data=JSON.parse(raw.slice(fence.length,raw.lastIndexOf('\n')))
  return normalizeMap(data)
}

// Parse outer Markdown fences so examples inside larger code blocks stay literal.
export function mapBlocks(body){
  if(!body.includes(fence))return []
  const result=[]
  for(let n=markdownLanguage.parser.parse(body).topNode.firstChild;n;n=n.nextSibling){
    if(n.name!=='FencedCode')continue
    const raw=body.slice(n.from,n.to)
    if(!raw.startsWith(fence+'\n')||!raw.endsWith('\n```'))continue
    let map=null
    try{map=decodeMap(raw)}catch{/* Keep unsupported blocks in source form. */}
    result.push({from:n.from,to:n.to,raw,map})
  }
  return result
}

export function mapTopics(root){
  const result=[]
  function visit(node){result.push(node.topic);node.children?.forEach(visit)}
  visit(root)
  return result
}
export function transformOutsideMaps(body,transform,mapText=b=>b.raw){
  let offset=0,out=''
  for(const block of mapBlocks(body)){
    out+=transform(body.slice(offset,block.from))+mapText(block)
    offset=block.to
  }
  return out+transform(body.slice(offset))
}
export function readableBody(body){
  return transformOutsideMaps(body,s=>s,b=>b.map?'思维导图 · '+mapTopics(b.map.root).join(' '):'无法读取的导图')
}

export function newMap(text='',title=''){
  const root={id:uid(),topic:'中心主题',children:[]}
  const map={version:1,id:uid(),layout:'right',root}
  if(!text.trim())return map
  const stack=[{indent:-1,node:root}]
  const rows=text.split('\n').filter(s=>s.trim())
  for(const row of rows){
    const [,indent,content]=row.match(/^(\s*)(.*)$/)
    const width=indent.replaceAll('\t','    ').length
    const topic=content.replace(/^(?:[-*+] |\d+[.)] |#{1,6} )(?:\[[xX ]\] )?/,'').trim()
    if(!topic)continue
    while(stack.length>1&&stack.at(-1).indent>=width)stack.pop()
    const node={id:uid(),topic,children:[]}
    stack.at(-1).node.children.push(node)
    stack.push({indent:width,node})
  }
  if(root.children.length===1)map.root=root.children[0]
  else root.topic=(title.trim()||'中心主题').slice(0,120)
  map.root=cleanTree(map.root)
  return map
}

// Edits are based on the exact document snapshot that opened the canvas.
export function mapSession(state,existing,title){
  const doc=state.doc
  if(existing)return {...existing,doc,replace:true,before:'',after:''}
  const {from,to,empty}=state.selection.main
  const last=doc.lineAt(empty?to:to-1)
  const pos=empty?blockPosition(doc,from):last.to
  const body=doc.toString()
  if(mapBlocks(body).some(b=>from<b.to&&to>b.from))throw Error('请直接点击已有导图进行编辑')
  const map=newMap(state.sliceDoc(from,to),title)
  const before=pos===doc.lineAt(pos).from?'':'\n\n'
  const after=body[pos]==='\n'?'\n':'\n\n'
  const proposed=body.slice(0,pos)+before+encodeMap(map)+after+body.slice(pos)
  if(!mapBlocks(proposed).some(b=>b.from===pos+before.length&&b.map?.id===map.id))
    throw Error('请在代码块外的独立段落插入导图')
  return {from:pos,to:pos,doc,map,replace:false,before,after}
}
export function mapEdit(session,root,layout=session.map.layout){
  const {from,to,before,after,map}=session
  const insert=before+encodeMap({...map,root,layout})+after
  return {from,to,insert}
}
