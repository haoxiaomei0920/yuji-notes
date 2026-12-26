import {transformOutsideMaps} from './mindmap.js'
export const call = (op, data={}) => window.yuji?window.yuji.request({op,...data}):window.webkit.messageHandlers.vault.postMessage({op,...data})
export const base = p => p.split('/').pop()
export const dir = p => p.split('/').slice(0,-1).join('/')
export const join = (folder,file) => [folder,file].filter(Boolean).join('/')
export const origin = p => p.replace(/^\.yuji\/trash\/[^/]+\//,'')
export function compareNotes(a,b,sort){
  const priority=Number(!!b.pinned&&!b.trash)-Number(!!a.pinned&&!a.trash)
  return priority||(sort===2?a.title.localeCompare(b.title,'zh-CN'):(b.mtime-a.mtime)*(sort===1?-1:1))
}
export function resolve(path,url){
  const a=dir(origin(path)).split('/').filter(Boolean)
  if (/^(?:[a-z]+:|\/)/i.test(url)) return null
  for(const s of url.split('/')){
    if(!s||s==='.')continue
    if(s==='..'){if(!a.length)return null;a.pop()}
    else {try{a.push(decodeURIComponent(s))}catch{return null}}
  }
  return a.join('/')
}
export function relative(path,target){
  const a=dir(origin(path)).split('/').filter(Boolean),b=target.split('/')
  while(a.length&&a[0]===b[0]){a.shift();b.shift()}
  return '../'.repeat(a.length)+b.map(s=>encodeURIComponent(s).replaceAll('(','%28').replaceAll(')','%29')).join('/')
}
export function relocate(n,dest){
  return transformOutsideMaps(n.body,text=>text.replace(/(!?\[[^\]\n]*\]\()([^\s)]+)(\))/g,(all,left,url,right)=>{
    const target=resolve(n.path,url)
    return target && !/[?#]/.test(url) ? left+relative(dest,target)+right:all
  }))
}
const tagField=/^tags:[ \t]*([^\n]*)(?:\n[ \t]*-[ \t]+[^\n]+)*/m
function parseTags(header){
  const m=header.match(tagField)
  if(!m)return []
  const scalar=m[1].trim()
  if(!scalar)return m[0].split('\n').slice(1).map(s=>s.replace(/^\s*-\s+/,'').trim().replace(/^['"]|['"]$/g,''))
  try{
    const result=JSON.parse(scalar)
    if(Array.isArray(result))return result.filter(s=>typeof s==='string'&&s)
  }catch{}
  return scalar.replace(/^\[|\]$/g,'').split(',').map(s=>s.trim().replace(/^['"]|['"]$/g,'')).filter(Boolean)
}
export function parse(file) {
  const {raw,path}=file
  const text=raw.replace(/\r\n/g,'\n')
  if(file.single)return {...file,title:base(path),body:text.replace(/^\uFEFF/,''),header:'',h:'',tags:[],star:false,trash:false,folder:''}
  const meta=text.match(/^---\n([\s\S]*?)^---[ \t]*(?:\n|$)/m)
  const header=meta?.index===0 ? meta[0]:''
  const rest=text.slice(header.length)
  const h=rest.match(/^(\n*)# +([^\n]*)(\n{0,2})/)
  const title=h?h[2]:base(path).replace(/\.(md|markdown)$/i,'')
  const tags=[...new Set(parseTags(header))]
  return {...file,title,header,h:h?.[0]||'',tags,star:/^starred: true *$/m.test(header),body:rest.slice(h?.[0].length||0),trash:origin(path)!==path,folder:dir(origin(path))}
}
export function pack(n){
  if(n.single){
    const body=n.raw.includes('\r\n')?n.body.replaceAll('\n','\r\n'):n.body
    return (n.raw.startsWith('\uFEFF')?'\uFEFF':'')+body
  }
  let header=n.header
  function field(name,value){
    if(!header)header='---\n---\n'
    const rx=name==='tags'?tagField:new RegExp('^'+name+':[^\\n]*$','m')
    const line=name+': '+value
    header=rx.test(header)?header.replace(rx,()=>line):header.replace(/^---\n/,()=> '---\n'+line+'\n')
  }
  if(n.tagsChanged)field('tags',JSON.stringify(n.tags))
  if(n.starChanged)field('starred',String(n.star))
  const title=n.titleChanged?'# '+n.title+'\n\n':n.h
  const joinText=(a,b)=>a&&b&&!a.endsWith('\n')?a+'\n'+b:a+b
  const out=joinText(header,joinText(title,n.body))
  return n.raw.includes('\r\n') ? out.replaceAll('\n','\r\n'):out
}
export function preview(body,term=''){
  const at=term?body.toLowerCase().indexOf(term):-1
  const start=Math.max(0,at-16)
  return (start?'…':'')+body.slice(start,start+1600).replace(/^> ?\[!TIP\][ \t]*$/gmi,'').replace(/!\[.*?\]\(.*?\)/g,'').replace(/\[(.*?)\]\(.*?\)/g,'$1').replace(/[#>*`~_]|^- \[.\]|^- /gm,'').trim().replace(/\s+/g,' ')
}
