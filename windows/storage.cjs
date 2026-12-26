const fs = require('node:fs/promises')
const path = require('node:path')
const {createHash,randomUUID} = require('node:crypto')
const {TextDecoder} = require('node:util')
const hash = data => createHash('sha256').update(data).digest('hex')
const markdown = name => /\.(?:md|markdown)$/i.test(name)
const slash = s => s.split(path.sep).join('/')
const identity = s => process.platform==='win32' ? s.toLowerCase() : s
const trash = '.yuji/trash/'
const invalid = s => !s || /[<>:"/\\|?*\x00-\x1f]|[ .]$/.test(s) ||
  /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\..*)?$/i.test(s)
const asset = s => /\.(png|jpe?g|gif|webp)$/i.exec(s)?.[1].toLowerCase()
const absent = err => {if(err.code!=='ENOENT')throw err;return null}
const exists = async file => !!(await fs.lstat(file).catch(absent))
const forget = file => fs.unlink(file).catch(absent)

// A sibling temp file keeps a failed or interrupted save away from the original.
async function atomic(file,data){
  const tmp=path.join(path.dirname(file),'.yuji-'+randomUUID()+'.tmp')
  try{
    await fs.writeFile(tmp,data,{flag:'wx',flush:true})
    await fs.rename(tmp,file)
  }finally{await forget(tmp)}
}
async function unique(file,data){
  const {name,ext,dir}=path.parse(file)
  for(let i=1;;i++){
    const next=i===1?file:path.join(dir,name+' '+i+ext)
    if(data===undefined){if(!await exists(next))return next;continue}
    try{await fs.writeFile(next,data,{flag:'wx',flush:true});return next}
    catch(e){if(e.code!=='EEXIST')throw e}
  }
}
async function regular(file){
  const stat=await fs.lstat(file)
  if(!stat.isFile()||stat.isSymbolicLink())throw Error('请选择普通文件')
  return stat
}
function decode(bytes){
  try{
    const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
    if(s.includes('\0'))throw Error()
    return s
  }catch{throw Error('文件不是有效的 UTF-8 文本')}
}
async function config(file,fallback){
  const body=await fs.readFile(file,'utf8').catch(absent)
  return body===null?fallback:JSON.parse(body)
}

class Store {
  static async open(target,cache,single=false){
    const resolved=await fs.realpath(target)
    if(single){
      if(!markdown(resolved))throw Error('请选择 Markdown 文件')
      await regular(resolved)
    }else if(!(await fs.stat(resolved)).isDirectory())throw Error('请选择文件夹')
    await fs.mkdir(cache,{recursive:true})
    const base=path.join(cache,hash((single?'file:':'vault:')+identity(resolved)))
    const store=new Store()
    store.root=single?path.dirname(resolved):resolved
    store.file=single?resolved:null
    store.pending=base+'.draft'
    store.pinFile=base+'.pins'
    store.pins=new Set(single?[]:await config(store.pinFile,[]))
    store.cache=cache
    store.queue=Promise.resolve()
    return store
  }
  run(action){
    const task=this.queue.then(action)
    this.queue=task.catch(()=>{})
    return task
  }
  perform(a){return this.run(()=>this.dispatch(a))}
  relative(file){return slash(path.relative(this.root,file))}
  libraryNote(file){
    const rel=this.relative(file)
    return markdown(rel)&&!path.isAbsolute(rel)&&rel.split('/').every(s=>!invalid(s)&&!s.startsWith('.')&&!/^(assets|node_modules)$/i.test(s))
  }
  async resolve(rel,privatePath=false){
    if(typeof rel!=='string'||!rel)throw Error('路径无效')
    let file=this.root
    const parts=rel.split('/')
    for(const [i,s] of parts.entries()){
      if(invalid(s)||(s.startsWith('.')&&!(privatePath&&i===0&&rel.startsWith(trash))))throw Error('文件名或路径无效')
      file=path.join(file,s)
      const st=await fs.lstat(file).catch(absent)
      if(st?.isSymbolicLink())throw Error('不支持符号链接或目录连接')
    }
    return file
  }
  async note(p){
    if(!markdown(p))throw Error('请选择 .md 或 .markdown 文件')
    if(this.file){
      if(path.basename(this.file)!==p)throw Error('文件路径已改变')
      return this.file
    }
    return this.resolve(p,true)
  }
  async read(file){
    const stat=await regular(file)
    const bytes=await fs.readFile(file)
    const p=this.relative(file)
    return {path:p,raw:decode(bytes),rev:hash(bytes),mtime:stat.mtimeMs,pinned:this.pins.has(p),single:!!this.file}
  }
  async recover(){
    const draft=await config(this.pending,null)
    if(!draft)return ''
    const file=await this.note(draft.path)
    let saved=''
    if((await fs.readFile(file,'utf8').catch(absent))!==draft.raw){
      const parent=await exists(path.dirname(file))?path.dirname(file):this.root
      saved=this.relative(await unique(path.join(parent,'恢复草稿-'+path.basename(file)),draft.raw))
    }
    await forget(this.pending)
    return saved
  }
  async scan(){
    const recovered=await this.recover()
    const notes=[],folders=[],skipped=[]
    const walk=async(dir,deleted)=>{
      for(const item of await fs.readdir(dir,{withFileTypes:true})){
        if(item.name.startsWith('.')||item.isSymbolicLink())continue
        const file=path.join(dir,item.name),p=this.relative(file)
        try{
          if(item.isDirectory()){
            if(!deleted&&/^(assets|node_modules)$/i.test(item.name))continue
            if(!deleted)folders.push(p)
            await walk(file,deleted)
          }else if(item.isFile()&&markdown(item.name))notes.push(await this.read(file))
        }catch{skipped.push(p)}
      }
    }
    if(this.file)notes.push(await this.read(this.file))
    else{
      await walk(this.root,false)
      const bin=path.dirname(await this.resolve(trash+'check',true))
      if(await exists(bin))await walk(bin,true)
    }
    return {root:slash(this.root),notes,folders,skipped,recovered}
  }
  async pin(p,value){
    const next=new Set(this.pins)
    if(value)next.add(p);else next.delete(p)
    await atomic(this.pinFile,JSON.stringify([...next]))
    this.pins=next
    return value
  }
  async media({op,path:p,ext,data}){
    if(op==='loadImage'){
      const type=asset(p)
      if(!type)throw Error('图片格式不支持')
      const file=await this.resolve(p)
      await regular(file)
      return 'data:image/'+(type==='jpg'?'jpeg':type)+';base64,'+await fs.readFile(file,'base64')
    }
    if(!/^(png|jpg|jpeg|gif|webp)$/.test(ext))throw Error('图片格式不支持')
    const file=await this.resolve('assets/'+randomUUID()+'.'+ext)
    await fs.mkdir(path.dirname(file),{recursive:true})
    await fs.writeFile(file,Buffer.from(data,'base64'),{flag:'wx'})
    return this.relative(file)
  }
  async dispatch(a){
    const {op,path:p,raw,rev}=a
    if(op==='scan')return this.scan()
    if(op==='image'||op==='loadImage')return this.media(a)
    if(this.file){
      if(op==='revision')return (await this.read(this.file)).rev
      if(!['save','draft','discardDraft'].includes(op))throw Error('独立文稿不支持此操作')
    }
    if(op==='folder'||op==='removeFolder'){
      const dir=await this.resolve(p)
      if(op==='folder'){
        if(/^(assets|node_modules)$/i.test(path.basename(dir)))throw Error('文件夹名称已被保留')
        await fs.mkdir(dir)
      }else await fs.rmdir(dir)
      return true
    }
    const file=await this.note(p)
    const deleted=p.startsWith(trash)
    if(deleted&&!['restore','purge','readNote'].includes(op))throw Error('请先恢复笔记')
    if(['save','draft','create'].includes(op)&&(typeof raw!=='string'||raw.includes('\0')))throw Error('正文无效')
    if(op==='readNote')return this.read(file)
    if(op==='create'){
      const created=await unique(file,raw)
      if(this.pins.has(this.relative(created)))await this.pin(this.relative(created),false)
      return this.read(created)
    }
    if(op==='pin'){await regular(file);return this.pin(p,!!a.pinned)}
    if(op==='discardDraft'){
      const draft=await config(this.pending,null)
      if(draft&&draft.path!==p)throw Error('草稿路径不匹配')
      await forget(this.pending)
      return true
    }
    if(op==='draft'){await atomic(this.pending,JSON.stringify({path:p,raw}));return true}
    const current=await this.read(file).catch(absent)
    if(op==='save'){
      let target=file
      if(current?.rev!==rev){
        const parent=await exists(path.dirname(file))?path.dirname(file):this.root
        target=await unique(path.join(parent,'冲突副本-'+path.basename(file)),raw)
      }else if(current.raw!==raw)await atomic(file,raw)
      const result=await this.read(target)
      const draft=await config(this.pending,null)
      if(draft?.path===p&&draft.raw===raw)await forget(this.pending)
      if(target!==file){
        result.conflict=true
        if(this.file)Object.assign(this,await Store.open(target,this.cache,true),{queue:this.queue})
      }
      return result
    }
    if(!current||current.rev!==rev)throw Error('文件已被修改，请先刷新笔记库')
    if(op==='purge'&&deleted){
      await require('electron').shell.trashItem(file)
      if(this.pins.has(p))await this.pin(p,false)
      return true
    }
    let dest
    if(op==='restore'&&deleted)dest=await unique(await this.note(p.split('/').slice(3).join('/')))
    else if(op==='trash')dest=await this.note(trash+randomUUID()+'/'+p)
    else if(op==='move'&&!a.dest.startsWith(trash))dest=await this.note(a.dest)
    else throw Error('操作无效')
    if(file===dest)return current
    if(await exists(dest))throw Error('目标位置已有同名文件')
    await fs.mkdir(path.dirname(dest),{recursive:true})
    await fs.rename(file,dest)
    if(this.pins.has(p)){
      const next=new Set(this.pins)
      next.delete(p)
      next.add(this.relative(dest))
      await atomic(this.pinFile,JSON.stringify([...next]))
      this.pins=next
    }
    return this.read(dest)
  }
}
module.exports={Store,atomic,config,exists,markdown,slash,identity,invalid,regular}
