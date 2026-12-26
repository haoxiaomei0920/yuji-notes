import {windows,mod,shortcut,explorer,fileTitle} from './platform'
import {FindBar} from './FindBar'
import React,{useEffect,useRef,useState,useReducer} from 'react'
import {createRoot} from 'react-dom/client'
import {Save,FilePlus2,Settings,Search,Plus,PanelLeft,PanelLeftClose,PanelLeftOpen,FileText,Star,Trash2,Folder,FolderPlus,Hash,ChevronRight,ChevronDown,ArrowDownWideNarrow,ArrowUpDown,Ellipsis,Sun,Moon,Maximize,Minimize,ListTree,CalendarDays,Check,CheckCheck,RotateCcw,X,ChevronsUpDown,FolderOpen,RefreshCw,ImagePlus,CodeXml,Copy,FolderInput,ArrowLeft,Keyboard,Clock3,Tag,FolderSearch,TextInitial} from 'lucide-react'
import {base,dir,join,resolve,parse,pack,preview,relocate,call,compareNotes} from './model'
import {Pin} from 'lucide-react'
import {Editor} from './Editor'
import {format} from './format'
import {FormatBar,LinkDialog} from './FormatBar'
import {plainPaint} from './paint'
import {Colors} from './Colors'
import {readableTables} from './tableModel.js'
import {TableDialog} from './Table'
import {MindCanvas} from './MindCanvas'
import {mapSession,mapEdit,readableBody} from './mindmap'
import {isolateHistory} from '@codemirror/commands'
import './style.css'
import './mind.css'
import './rich.css'

const fmt=(t,full=false)=>{
  const d=new Date(t),n=new Date()
  const day=x=>x.toLocaleDateString('zh-CN')
  if(full)return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日'
  if(day(d)===day(n))return d.toTimeString().slice(0,5)
  n.setDate(n.getDate()-1)
  if(day(d)===day(n))return '昨天'
  return (n.getFullYear()===d.getFullYear()?'':d.getFullYear()+'/')+(d.getMonth()+1)+'月'+d.getDate()+'日'
}
const ranks=['工作','学习','生活','旅行']
const colors=['#399681','#e19752','#8b7abb','#638fd2','#d77c86','#6fa54a']
function color(t){const i=['旅行','灵感','设计','阅读','随笔','会议'].indexOf(t);return colors[i>=0?i:t.charCodeAt(0)%6]}
const defaults={theme:'light',mode:0,sort:0,fold:[],last:''}
const single=windows?window.yuji.single:!!window.singleFile
if(windows){
  document.documentElement.classList.add('windows')
  window.yuji.listen((action,data)=>action==='show-note'?window.openNote(data):window.command(data))
}
const prefs={...defaults,...JSON.parse(localStorage.getItem('yuji-v1')||'{}')}
const db={notes:[],folders:[],root:'',current:null,dirty:false,state:'',seq:0}
const cache=new WeakMap()
function searchable(note){
  if(!/yuji-mindmap|<span |<mark>|\|/.test(note.body))return note.body
  let entry=cache.get(note)
  if(entry?.body!==note.body){
    entry={body:note.body,text:plainPaint(readableTables(readableBody(note.body)))}
    cache.set(note,entry)
  }
  return entry.text
}
const byPath=file=>({...parse(file),id:++db.seq})
const valid=s=>s.trim()&&!/^[.\s]|[\/:\x00-\x1f]/.test(s)&&s.length<=75
const clean=fileTitle
const tip=(label,key='')=>({'aria-label':label,title:label+(key?'  '+shortcut(key):'')})
const btn=(label,I,act,cls='',key='')=><button {...tip(label,key)} className={'icon '+cls} onClick={act}><I/></button>
const action=(text,I,fn,selected=false,hot='')=><button key={text} className={'action '+(selected?'selected':'')} onClick={fn}><I/>{text}<span className="tail">{selected?<Check/>:shortcut(hot)}</span></button>
function Logo(){return <svg viewBox="0 0 38 38" className="logo"><rect width="38" height="38" rx="11" fill="var(--accent)"/><path fill="#fff" d="M5 25Q14 22 21 10Q24 19 33 22L33 24Q24 24 19 20Q14 25 5 26ZM8 29Q17 24 29 28Q20 27 8 30Z"/><circle cx="12.5" cy="12" r="3.4" fill="#f5d7a1"/></svg>}
let timeout,saveTimer,saving,locking=false
function App(){
  const [,draw]=useReducer(x=>x+1,0)
  const [mode,setMode]=useState(single?2:prefs.mode),[filter,setFilter]=useState({kind:'all'}),[query,setQuery]=useState('')
  const [changed,external]=useState(false),[requested,requestNote]=useState('')
  const [menu,popup]=useState(''),[modal,dialog]=useState(null),[toast,setToast]=useState('')
  const [finding,setFinding]=useState(null)
  const [source,toggleSource]=useState(false),[outline,setOutline]=useState(false)
  const mind=useRef(),editor=useRef(),watch=useRef(),search=useRef(),doc=useRef(),title=useRef(),upload=useRef(),list=useRef()
  const n=db.current,dark=prefs.theme==='dark'
  const systemBin=windows?'系统回收站':'系统废纸篓'
  const active=db.notes.filter(x=>!x.trash)
  const tags=Array.from(new Set(active.flatMap(x=>x.tags))).sort((a,b)=>a.localeCompare(b,'zh-CN'))
  const folders=[...db.folders].sort((a,b)=>{
    const rank=s=>{const i=ranks.indexOf(s.split('/')[0]);return i<0?99:i}
    return rank(a)-rank(b)||a.localeCompare(b,'zh-CN')
  })
  const fields={all:'全部笔记',star:'星标笔记',trash:'废纸篓',folder:base(filter.key||''),tag:'# '+filter.key}
  const sortNames=['修改时间','最早修改','标题名称']
  const term=query.trim().toLowerCase()
  function filtered(f=filter,q=term){
    const found=db.notes.filter(x=>q?!x.trash&&[x.title,searchable(x),...x.tags].some(v=>v.toLowerCase().includes(q)):
      f.kind==='trash'?x.trash:!x.trash&&(f.kind==='all'||(f.kind==='star'&&x.star)||(f.kind==='folder'&&(x.folder===f.key||x.folder.startsWith(f.key+'/')))||(f.kind==='tag'&&x.tags.includes(f.key))))
    return found.sort((a,b)=>compareNotes(a,b,prefs.sort))
  }
  const rows=filtered()
  const persist=(patch={})=>{Object.assign(prefs,patch);if(!single)localStorage.setItem('yuji-v1',JSON.stringify(prefs));draw()}
  const layout=m=>{setMode(m);persist({mode:m});popup('');if(m===2)setOutline(false)}
  const notify=s=>{setToast(s);clearTimeout(timeout);timeout=setTimeout(()=>setToast(''),3800)}
  function select(x,edit=false){
    if(db.current!==x)setFinding(null)
    db.current=x||null
    db.state='saved'
    popup('');setOutline(false)
    persist({last:x?.path||''})
    if(doc.current)doc.current.scrollTop=0
    if(edit)requestAnimationFrame(()=>{title.current?.focus();title.current?.select()})
  }
  function load(result){
    external(false)
    Object.assign(db,{root:result.root,notes:result.notes.map(byPath),folders:result.folders,dirty:false})
    setQuery('');setFilter({kind:'all'})
    select(db.notes.find(x=>!x.trash&&x.path===(result.recovered||prefs.last))||filtered({kind:'all'},'')[0])
    if(result.recovered)dialog({type:'info',heading:'已恢复上次的编辑',desc:'未保存的内容已另存为「'+result.recovered+'」，原文件仍然保留。'})
    if(result.skipped.length)notify('有 '+result.skipped.length+' 项无法读取，已跳过')
    if(!db.current&&!single)layout(0)
  }
  function change(patch){
    if(!db.current||db.current.trash)return
    Object.assign(db.current,patch)
    db.dirty=true;db.state='pending'
    call('draft',{path:db.current.path,raw:pack(db.current)}).catch(()=>notify('草稿暂存失败，请检查磁盘空间'))
    clearTimeout(saveTimer);saveTimer=setTimeout(flush,350);draw()
  }
  async function write(){
    while(db.dirty){
      const x=db.current
      db.dirty=false
      try{
        const raw=pack(x)
        const res=await call('save',{path:x.path,rev:x.rev,raw})
        if(res.conflict){
          const copy=byPath(res)
          if(single){db.notes=[copy];external(false)}else db.notes.push(copy)
          if(db.dirty){Object.assign(copy,{title:x.title,body:x.body,star:x.star,tags:x.tags,titleChanged:true,tagsChanged:true,starChanged:true})}
          select(copy)
          dialog({type:'info',heading:'已保留两个版本',desc:'原文件在外部发生变化。你的修改已保存到「'+base(res.path)+'」，请在'+explorer+'中查看原文件。'})
        }else{
          Object.assign(x,{mtime:res.mtime,rev:res.rev,raw})
          if(x.rename&&!db.dirty&&clean(x.title)){
            const dest=join(x.folder,clean(x.title)+x.path.slice(x.path.lastIndexOf('.')))
            if(x.path!==dest){
              try{
                const renamed=await call('move',{dest,path:x.path,rev:x.rev})
                x.path=renamed.path;persist({last:x.path})
              }catch(e){notify('标题已保存，文件名未更改。'+e.message)}
            }
            x.rename=false
          }
        }
      }catch(e){db.dirty=true;db.state='error';notify('未能保存 · '+e.message);draw();return false}
    }
    db.state='saved';draw();return true
  }
  function flush(){
    clearTimeout(saveTimer)
    if(!saving)saving=write().finally(()=>{saving=null})
    return saving
  }
  async function run(fn){
    if(locking)return
    finishTitle()
    locking=true;popup('')
    try{if(await flush())await fn()}
    catch(e){notify(e.message)}
    finally{locking=false}
  }
  function refresh(op='scan'){
    run(async()=>{const result=await call(op);if(result){load(result);if(!result.skipped.length&&op==='scan')notify(single?'已从磁盘重新载入':'已刷新笔记库')}})
  }
  function filterBy(kind,key){
    run(()=>{
      const f={kind,key}
      setQuery('');setFilter(f)
      if(mode!==0)layout(0)
      select(filtered(f,'')[0]);if(list.current)list.current.scrollTop=0
    })
  }
  function create(copy=false){
    run(async()=>{
      const folder=copy?n.folder:filter.kind==='folder'?filter.key:''
      const tag=filter.kind==='tag'?[filter.key]:[]
      const name=copy?clean(n.title)+' 副本':'未命名笔记'
      const raw=copy?pack({...n,title:name,titleChanged:true}):pack({raw:'',title:name,titleChanged:true,body:'',header:'',tags:tag,tagsChanged:!!tag.length,star:true,starChanged:filter.kind==='star'})
      const file=await call('create',{path:join(folder,name+'.md'),raw})
      const x=byPath(file);db.notes.unshift(x)
      setQuery('')
      if(filter.kind==='trash'||!filtered(filter,'').includes(x))setFilter({kind:'all'})
      select(x,true)
      setTimeout(()=>list.current?.querySelector('.chosen')?.scrollIntoView({block:'nearest'}),50)
    })
  }
  function fileAction(op,folder){
    run(async()=>{
      const x=db.current,others=filtered().filter(y=>y!==x)
      const dest=op==='move'?join(folder,base(x.path)):undefined
      const newBody=dest&&relocate(x,dest)
      const result=await call(op,{path:x.path,rev:x.rev,dest})
      if(op==='purge')db.notes=db.notes.filter(y=>y!==x)
      else Object.assign(x,parse(result),{rename:false,starChanged:false,tagsChanged:false,titleChanged:false})
      if(op==='move'){
        if(filter.kind==='folder')setFilter({kind:'folder',key:folder,...(!folder&&{kind:'all'})})
        if(newBody!==x.body){x.id=++db.seq;change({body:newBody});await flush()}
        persist({last:x.path})
        notify('已移至'+(folder||'笔记库根目录'))
      }else{
        select(others[0]);notify({trash:'已移入废纸篓',restore:'已恢复笔记',purge:'已移至'+systemBin}[op])
      }
    })
  }
  function newFolder(parent=''){
    popup('');dialog({type:'input',heading:parent?'在「'+base(parent)+'」中新建文件夹':'新建文件夹',hint:'文件夹名称',submit:s=>{
      if(!valid(s))return '请输入有效的文件夹名称'
      const path=join(parent,s)
      if(folders.includes(path))return '文件夹已存在'
      run(async()=>{
        await call('folder',{path})
        db.folders.push(path);setFilter({kind:'folder',key:path});setQuery('');layout(0);select(null)
        persist({fold:prefs.fold.filter(k=>k!==parent&&k!=='$folders')})
      })
    }})
  }
  function openMind(view,existing,remove=false){
    if(view.state.readOnly||view!==editor.current||modal)return
    const note=db.current
    const doc=view.state.doc
    run(async()=>{
      if(view!==editor.current||db.current!==note||view.state.doc!==doc)return
      const session=mapSession(view.state,existing,note.title)
      if(existing&&doc.sliceString(session.from,session.to)!==existing.raw)throw Error('笔记已变化，请重新打开导图')
      const check=()=>{
        if(view!==editor.current||db.current!==note||view.state.doc!==doc)throw Error('笔记内容已改变，已停止写入')
      }
      function apply(edit){
        check()
        const skipLine=session.replace&&edit.insert&&doc.sliceString(edit.to,edit.to+1)==='\n'
        view.dispatch({changes:edit,selection:{anchor:edit.from+edit.insert.length+(skipLine?1:0)},
          annotations:isolateHistory.of('full'),userEvent:'mindmap',scrollIntoView:true})
      }
      function dismiss(){
        dialog(null)
        requestAnimationFrame(()=>{if(view===editor.current)view.focus()})
      }
      if(remove){
        dialog({type:'removeMap',heading:'删除这张思维导图？',desc:'所有节点都会从笔记中移除。可用正文的撤销按钮恢复。',
          submit:()=>{apply({from:session.from,to:session.to,insert:''});dismiss()}})
        return
      }
      let drafted=false
      const discard=async()=>{
        if(drafted)await call('discardDraft',{path:note.path})
        drafted=false
      }
      session.title=note.title
      session.copy=text=>call('copyOutline',{text})
      session.draft=async (root,layout)=>{
        check()
        if(!root)return discard()
        const {from,to,insert}=mapEdit(session,root,layout)
        const body=doc.sliceString(0,from)+insert+doc.sliceString(to)
        drafted=true
        await call('draft',{path:note.path,raw:pack({...note,body})})
      }
      session.finish=async (root,layout)=>{
        if(root)apply(mapEdit(session,root,layout))
        else await discard()
        dismiss()
        return flush()
      }
      dialog({type:'mind',session})
    })
  }
  function addTag(){
    popup('');dialog({type:'tag',heading:'管理标签',hint:'输入新标签，按回车添加'})
  }
  function updateTag(t){
    const x=db.current
    change({tagsChanged:true,tags:x.tags.includes(t)?x.tags.filter(a=>a!==t):[...x.tags,t]})
  }
  function focusSearch(){layout(0);requestAnimationFrame(()=>search.current?.select())}
  async function checkRevision(){
    const x=db.current
    if(!single||!x||db.dirty||saving)return
    try{
      const rev=await call('revision')
      if(x===db.current&&!db.dirty&&!saving)external(x.rev!==rev)
    }catch{if(x===db.current)external(true)}
  }
  // Finder requests must not close a dialog or throw away an edit already in flight.
  window.openNote=path=>{if(!single)requestNote(path)}
  useEffect(()=>{
    if(!requested||modal||single)return
    let stop=false
    async function reveal(){
      if(locking){setTimeout(()=>{if(!stop)reveal()},100);return}
      await run(async()=>{
        const file=await call('readNote',{path:requested})
        if(stop||db.dirty||saving)return
        const idx=db.notes.findIndex(x=>x.path===requested)
        const found=idx>=0&&db.notes[idx].rev===file.rev?db.notes[idx]:byPath(file)
        if(idx>=0)db.notes[idx]=found
        else db.notes.push(found)
        setQuery('');setFilter({kind:'all'})
        if(db.current!==found)select(found)
        else draw()
        requestAnimationFrame(()=>list.current?.querySelector('.chosen')?.scrollIntoView({block:'nearest'}))
      })
      if(!stop)requestNote('')
    }
    reveal()
    return ()=>{stop=true}
  },[requested,modal])
  useEffect(()=>{
    if(!single)return
    window.addEventListener('focus',checkRevision)
    const timer=setInterval(()=>{if(document.hasFocus())checkRevision()},4000)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',checkRevision)}
  },[])
  function command(cmd){
    if(['mind','table'].includes(modal?.type)){
      if(cmd==='save')mind.current?.save()
      return
    }
    if(modal)return
    if(cmd==='find'||cmd==='replace'){
      const v=editor.current
      if(!v)return
      const sel=v.state.selection.main
      const text=sel.to-sel.from<256?v.state.sliceDoc(sel.from,sel.to):''
      popup('')
      setFinding({replace:cmd==='replace',from:sel.from,text:text.includes('\n')?'':text})
      return
    }
    if(cmd==='check')return checkRevision()
    if(['library','openFile','settings'].includes(cmd)){popup('');return call(cmd)}
    if(cmd==='saveAs'||cmd==='importFile'){
      if(!db.current)return
      return run(async()=>{
        const x=db.current
        const name=await call(cmd,{path:x.path,raw:pack(x)})
        if(name)notify((cmd==='saveAs'?'已另存为「':'已复制到笔记库「')+name+'」')
      })
    }
    if(single&&['new','folder','search','side','focus','open'].includes(cmd))return
    if(cmd==='callout'||cmd==='mark'){
      if(editor.current?.hasFocus)format(editor.current,cmd)
      else notify('请先在正文中放置光标或选中段落')
      return
    }
    const map={new:()=>create(),folder:()=>newFolder(),save:()=>run(()=>notify('已保存到本地')),open:()=>refresh('open'),refresh:()=>refresh(),search:focusSearch,side:()=>layout(mode===0?1:0),focus:()=>layout(mode===2?0:2),theme:()=>{persist({theme:dark?'light':'dark'});popup('')},source:()=>{toggleSource(!source);popup('')},show:()=>call('show',{path:db.current?.path})}
    map[cmd]?.()
  }
  function finishTitle(){
    const x=db.current
    if(x?.needsRename&&!x.trash){x.needsRename=false;x.rename=true;change({})}
  }
  window.closeEditor=()=>mind.current?mind.current.quit():window.flush()
  window.flush=()=>{finishTitle();return flush()};window.command=command
  useEffect(()=>{
    ;(async()=>{
      const smoke=await call('ready')
      try{
        load(await call('scan'))
        await call('loaded')
        if(smoke)await window.smokeTest()
      }catch(e){
        if(smoke)await call('report',{ok:false,details:e.message+' '+e.stack})
        else dialog({type:'info',heading:single?'无法打开文件':'无法读取笔记库',desc:e.message+(single?'。请检查文件权限和 UTF-8 编码。':'。可用 '+shortcut('⌘O')+' 选择其他文件夹。')})
      }
    })()
    const blur=()=>window.flush()
    window.addEventListener('blur',blur)
    return ()=>window.removeEventListener('blur',blur)
  },[])
  useEffect(()=>{document.documentElement.dataset.theme=prefs.theme;call('theme',{dark})},[dark])
  useEffect(()=>{
    function key(e){
      if(e.isComposing||['mind','table','color'].includes(modal?.type))return
      if(e.key==='Escape'){
        if(modal){dialog(null);if(modal.type==='link')modal.view.focus()}
        else if(menu)popup('')
        else if(finding)setFinding(null)
        else if(query)setQuery('')
        else if(outline)setOutline(false)
        else if(!single&&mode!==0)layout(0)
      }
      if(mod(e)&&!modal&&!e.defaultPrevented){
        const c=({n:e.shiftKey?'folder':'new',s:e.shiftKey?'saveAs':'save',k:'search','/':'source','\\':'side',f:e.shiftKey?'focus':'find'})[e.key.toLowerCase()]
        if(c){e.preventDefault();command(c)}
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const pop=s=>popup(s===menu?'':s)
  const isFold=k=>prefs.fold.includes(k)
  const fold=k=>persist({fold:isFold(k)?prefs.fold.filter(x=>x!==k):[...prefs.fold,k]})
  const nav=(kind,key,label,I,num,depth=0)=>{
    const child=kind==='folder'&&folders.some(p=>dir(p)===key)
    return <div key={kind+key} className={'nav '+(!query&&filter.kind===kind&&filter.key===key?'active':'')} style={{paddingLeft:12+depth*14}} onContextMenu={e=>{if(kind==='folder'){e.preventDefault();dialog({type:'folder',heading:key})}}}>
      {child&&<button className="fold" onClick={()=>fold(key)}>{isFold(key)?<ChevronRight/>:<ChevronDown/>}</button>}
      <button onClick={()=>filterBy(kind,key)}><I style={kind==='tag'?{color:color(key)}:{}}/><span>{label}</span><small>{num}</small></button>
      {kind==='folder'&&<button className="navMore" aria-label={key+'选项'} onClick={()=>dialog({type:'folder',heading:key})}><Ellipsis/></button>}
    </div>
  }
  function folderTree(parent='',depth=0){
    return folders.filter(p=>dir(p)===parent).map(p=><React.Fragment key={p}>{nav('folder',p,base(p),Folder,active.filter(x=>x.folder===p||x.folder.startsWith(p+'/')).length,depth)}{!isFold(p)&&folderTree(p,depth+1)}</React.Fragment>)
  }
  const section=(k,label)=><div className="section"><button onClick={()=>fold(k)}>{label}{isFold(k)?<ChevronRight/>:<ChevronDown/>}</button>{k==='$folders'&&btn('新建文件夹',Plus,()=>newFolder(),'','⌘⇧N')}</div>
  const star=()=>change({star:!n.star,starChanged:true})
  function pinButton(x,inList=false){
    if(single||x.trash)return null
    const label=x.pinned?'取消置顶':'置顶笔记'
    const toggle=()=>run(async()=>{
      x.pinned=await call('pin',{path:x.path,pinned:!x.pinned})
      draw()
      requestAnimationFrame(()=>list.current?.querySelector('[data-note-id="'+x.id+'"]')?.scrollIntoView({block:'nearest'}))
    })
    return <button type="button" title={label} aria-label={inList?label+'「'+x.title+'」':label} aria-pressed={!!x.pinned}
      className={'icon pin'+(x.pinned?' on':'')} onMouseDown={e=>e.preventDefault()} onClick={toggle}><Pin/></button>
  }
  const wordCount=n?(searchable(n).replace(/^> ?\[!TIP\][ \t]*$/gmi,'').replace(/!?\[(.*?)\]\(.*?\)/g,(all,label)=>all.startsWith('!')?'':label).match(/\p{Script=Han}|[a-zA-Z0-9]+|[\p{L}\p{N}]/gu)||[]).length:0
  return <main className={'mode'+mode+(single?' single':'')} onMouseDown={e=>{
    if(!e.target.closest('.pop')&&!e.target.closest('button'))popup('')
    if(!windows&&e.target.closest('.drag')&&!e.target.closest('button,input'))call('drag')
  }}>
    {menu&&<div className="shield" onMouseDown={()=>popup('')}/>}
    {mode===0&&<aside className="side">
      <div className="sidehead drag">{btn('收起侧栏',PanelLeftClose,()=>layout(1),'','⌘\\')}</div>
      <div className="search"><Search/><input ref={search} value={query} placeholder="搜索笔记" aria-label="搜索笔记" onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(!e.isComposing&&e.key==='Enter'&&rows[0])run(()=>select(rows[0]))}}/>{query?btn('清空搜索',X,()=>setQuery('')):<kbd>{shortcut('⌘ K')}</kbd>}</div>
      <button className="new" onClick={()=>create()}><Plus/>新建笔记<kbd>{shortcut('⌘ N')}</kbd></button>
      <div className="navs">
        {nav('all',undefined,'全部笔记',FileText,active.length)}
        {nav('star',undefined,'星标笔记',Star,active.filter(x=>x.star).length)}
        {nav('trash',undefined,'废纸篓',Trash2,db.notes.length-active.length)}
        {section('$folders','文件夹')}
        {!isFold('$folders')&&folderTree()}
        {section('$tags','标签')}
        {!isFold('$tags')&&tags.map(t=>nav('tag',t,t,Hash,active.filter(x=>x.tags.includes(t)).length))}
      </div>
      <footer className="account">
        <button onClick={()=>pop('settings')} title={db.root}><Logo/><strong>{base(db.root)||'屿记'}</strong><ChevronsUpDown/></button>
        {btn(dark?'浅色模式':'深色模式',dark?Sun:Moon,()=>command('theme'))}
        {menu==='settings'&&<div className="pop up">
          <div className="path">{db.root}</div>
          {action('打开 Markdown 文件',FileText,()=>command('openFile'),false,'⌘⇧O')}
          {action('默认 Markdown 编辑器',Settings,()=>command('settings'))}
          <hr/>
          {action('打开其他笔记库',FolderOpen,()=>command('open'),false,'⌘O')}
          {action('在'+explorer+'中打开',FolderSearch,()=>{popup('');call('show')})}
          {action('刷新笔记库',RefreshCw,()=>refresh(),false,'⌘R')}
          {action('快捷键',Keyboard,()=>{popup('');dialog({type:'keys',heading:'快捷键'})})}
        </div>}
      </footer>
    </aside>}
    {mode!==2&&<section className="library">
      <header className="drag">{mode===1&&btn('展开侧栏',PanelLeftOpen,()=>layout(0))}
        <h2 title={fields[filter.kind]}>{term?'搜索结果':fields[filter.kind]}</h2><span className="counter">{rows.length}</span>
        {btn('排序',ArrowDownWideNarrow,()=>pop('sort'),'right')}
        {menu==='sort'&&<div className="pop">{sortNames.map((label,i)=>action(label,i===2?ArrowUpDown:Clock3,()=>{persist({sort:i});popup('')},i===prefs.sort))}</div>}
      </header>
      <div className="rows" ref={list}>
        {rows.map(x=><div className="note-item" key={x.id} data-note-id={x.id}>
          <button className={'row '+(x===n?'chosen':'')} onClick={()=>run(()=>select(x))} onDoubleClick={()=>layout(2)}>
          <div className="rowtitle"><b>{x.title||'未命名笔记'}</b>{x.star&&<Star className="gold"/>}</div>
          <div className="preview">{preview(searchable(x),term)||'暂无正文'}</div>
          <div className="rowmeta">{fmt(x.mtime)}<i/><Folder/>{base(x.folder)||'根目录'}</div>
          </button>
          {pinButton(x,true)}
        </div>)}
        {!rows.length&&<div className="noRows">{term?'没有找到匹配的笔记':'这里还没有笔记'}</div>}
      </div>
    </section>}
    <section className="work">
      {single?<header className="toolbar drag file-head">
        {btn('显示笔记库',PanelLeft,()=>command('library'),'','⌘1')}
        {btn('打开 Markdown 文件',FolderOpen,()=>command('openFile'),'','⌘O')}
        <i/><button className="crumb" title={db.root+'/'+n?.path} onClick={()=>command('show')}><FileText/>{n?.path}</button>
        <div className="tools">
          {btn(prefs.hideBar?'显示排版工具栏':'隐藏排版工具栏',TextInitial,()=>persist({hideBar:!prefs.hideBar}),prefs.hideBar?'':'on')}
          {btn('文内查找',Search,()=>command('find'),finding?'on':'','⌘F')}
          {btn('文章大纲',ListTree,()=>setOutline(!outline),outline?'on':'')}
          {btn('另存为',Save,()=>command('saveAs'),'','⌘⇧S')}
          <button className="add-file" title="复制当前文稿到笔记库，保留原文件" onClick={()=>command('importFile')}><FilePlus2/>加入笔记库</button>
        </div>
      </header>:<header className="toolbar drag">
        {mode!==2&&btn(mode===1?'展开导航栏':'收起导航栏',PanelLeft,()=>command('side'))}
        {mode===2&&btn('返回笔记库',ArrowLeft,()=>layout(0))}
        {n&&<><button className="crumb" title={n.folder||db.root} onClick={()=>filterBy(n.trash?'trash':n.folder?'folder':'all',n.trash?undefined:n.folder||undefined)}><Folder/>{n.trash?'废纸篓':n.folder||'根目录'}</button>
        <div className="tools">
          {n.trash?<><button className="restore" onClick={()=>fileAction('restore')}><RotateCcw/>恢复</button>{btn('移至'+systemBin,Trash2,()=>dialog({type:'purge',heading:'移至'+systemBin+'？',desc:'之后需要在'+systemBin+'中找回这篇笔记。'}))}</>:<>
          {btn(prefs.hideBar?'显示排版工具栏':'隐藏排版工具栏',TextInitial,()=>persist({hideBar:!prefs.hideBar}),prefs.hideBar?'':'on')}
          {btn(n.star?'取消星标':'添加星标',Star,star,n.star?'gold':'')}
          {pinButton(n)}
          {btn('文内查找',Search,()=>command('find'),finding?'on':'','⌘F')}
          {btn('文章大纲',ListTree,()=>setOutline(!outline),outline?'on':'')}
          {btn(mode===2?'退出专注':'专注模式',mode===2?Minimize:Maximize,()=>command('focus'),'','⌘⇧F')}
          <i/>{btn('更多操作',Ellipsis,()=>pop('more'))}</>}
          {menu==='more'&&<div className="pop">
            {action('插入图片',ImagePlus,()=>{popup('');upload.current.click()})}
            {action('管理标签',Tag,addTag)}
            {action('正文源码',CodeXml,()=>command('source'),source,'⌘/')}
            <hr/>
            {action('移动到',FolderInput,()=>{popup('');dialog({type:'move',heading:'移动笔记到'})})}
            {action('另存为',Save,()=>command('saveAs'),false,'⌘⇧S')}
            {action('创建副本',Copy,()=>create(true))}
            {action('在'+explorer+'中显示',FolderSearch,()=>{popup('');command('show')})}
            <hr/>{action('移入废纸篓',Trash2,()=>fileAction('trash'))}
          </div>}
        </div></>}
      </header>}
      {single&&changed&&<div className="disk-change">磁盘文件已更改或移走。继续编辑会保留冲突副本。<button onClick={()=>command('refresh')}>重新载入</button></div>}
      {n&&!n.trash&&!prefs.hideBar&&<FormatBar {...{openMind,editor,watch,upload,menu,popup,dialog}}/>}
      {n&&finding&&<FindBar key={n.id} note={n} editor={editor} request={finding} source={source} close={()=>setFinding(null)} notify={notify}/>}
      <input type="file" hidden ref={upload} accept="image/png,image/jpeg,image/gif,image/webp" onChange={e=>{const f=e.target.files[0];if(f)editor.current?.addImage(f);e.target.value=''}}/>
      {n?<><div className="writing">
        <div className="scroll" ref={doc}>
          <article key={n.id}>
            {!single&&<><textarea rows="1" ref={el=>{title.current=el;if(el){el.style.height='0';el.style.height=el.scrollHeight+'px'}}} aria-label="笔记标题" readOnly={n.trash} value={n.title} placeholder="未命名笔记" onKeyDown={e=>{if(!e.isComposing&&e.key==='Enter'){e.preventDefault();editor.current?.focus()}}} onChange={e=>change({title:e.target.value.replace(/[\r\n]/g,''),titleChanged:true,needsRename:true})} onBlur={()=>{if(db.current===n&&n.needsRename)window.flush()}}/>
            <div className="metadata"><CalendarDays/>{fmt(n.mtime,true)}<i/>{n.tags.map(t=><button key={t} className="tag" style={{'--color':color(t)}} onClick={()=>filterBy('tag',t)}># {t}</button>)}{!n.trash&&btn('管理标签',Plus,addTag,'add')}</div></>}
            <Editor actions={{popup,upload,dialog,openMind}} watch={watch} note={n} change={change} editor={editor} source={source} notify={notify} onLink={url=>{
              if(/^https?:\/\//.test(url))call('link',{url})
              else if(single){
                const path=resolve(n.path,url)
                if(path)call('relative',{path}).catch(e=>notify(e.message))
                else notify('仅支持打开当前目录下的 Markdown 链接')
              }
              else {const to=active.find(x=>x.path===resolve(n.path,url));if(to)run(()=>select(to));else notify('找不到这篇笔记')}
            }}/>
          </article>
        </div>
        {outline&&<div className="outline"><strong>文章大纲</strong>{!/^#{1,6} /m.test(n.body)&&<p>添加标题后将在这里显示</p>}{n.body.split('\n').map((s,i)=>{const h=s.match(/^(#{1,6}) (.*)$/);return h?<button key={i} style={{paddingLeft:h[1].length*7}} onClick={()=>editor.current.jump(i+1)}>{h[2]}</button>:null})}</div>}
      </div>
      <footer className="status">
        {n.trash?'只读 · 废纸篓':<button onClick={()=>command('save')} className={db.state}><CheckCheck/>{db.state==='saved'?'已保存到本地':db.state==='error'?'保存失败 · 点击重试':'正在保存…'}</button>}
        {single&&<button className="file-path" title={db.root} onClick={()=>command('show')}><Folder/>{base(db.root)}</button>}
        <span>{wordCount} 字</span><i/><button className={source?'on':''} onClick={()=>command('source')} {...tip('切换正文源码','⌘/')}><CodeXml/>{source?'源码':'Markdown'}</button>
      </footer></>:single?<div className="empty"><button onClick={()=>command('openFile')}>打开其他 Markdown 文件</button></div>:<div className="empty"><Logo/><h2>{filter.kind==='trash'?'废纸篓是空的':'写下此刻的想法'}</h2>{filter.kind!=='trash'&&<button className="new" onClick={()=>create()}><Plus/>新建笔记</button>}</div>}
    </section>
    {modal?.type==='color'?<Colors anchor={modal.anchor} value={modal.value} close={()=>{dialog(null);modal.view.focus()}}
      choose={id=>{dialog(null);modal.view.focus();format(modal.view,id)}}/>:
      modal?.type==='table'?<TableDialog modal={modal} dialog={dialog} controller={mind} flush={flush}/>:
      modal?.type==='mind'?<MindCanvas session={modal.session} controller={mind} dark={dark}/>:modal?.type==='link'?<LinkDialog {...{modal,dialog}}/>:modal&&<Dialog {...{modal,dialog,n,tags,updateTag,fileAction,newFolder,run,filterBy}}/>}
    {toast&&<div className="toast" role="status">{toast}</div>}
  </main>
}

function Dialog({modal,dialog,n,tags,updateTag,fileAction,newFolder,run,filterBy}){
  const [value,input]=useState(''),[err,error]=useState('')
  const {type,heading,desc}=modal,close=()=>dialog(null)
  function submit(e){
    e.preventDefault()
    const s=value.trim()
    if(type==='input'){const reason=modal.submit(s);if(reason)return error(reason)}
    if(type==='tag'&&s){
      const t=s.replace(/^#/,'').trim()
      if(!t||t.length>40)return error('标签需要 1 至 40 个字符')
      if(!n.tags.includes(t))updateTag(t)
    }
    if(type==='removeMap')modal.submit()
    if(type==='purge')fileAction('purge')
    close()
  }
  return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
    <form onSubmit={submit}>
      <h3>{heading}</h3><div className="x" onClick={close}><X/></div>
      {desc&&<p>{desc}</p>}
      {type==='move'&&['',...db.folders].map(f=><button type="button" className="action" key={f} disabled={f===n.folder} onClick={()=>{close();fileAction('move',f)}}><Folder/>{f||'根目录'}</button>)}
      {type==='folder'&&<>
        <button type="button" className="action" onClick={()=>newFolder(heading)}><FolderPlus/>新建子文件夹</button>
        <button type="button" className="action" onClick={()=>{close();call('show',{path:heading})}}><FolderSearch/>在{explorer}中显示</button>
        <button type="button" className="action" onClick={()=>{close();run(async()=>{await call('removeFolder',{path:heading});db.folders=db.folders.filter(x=>x!==heading);setTimeout(()=>filterBy('all'),0)})}}><Trash2/>删除空文件夹</button>
      </>}
      {type==='keys'&&Object.entries({'文内查找':'⌘ F','新建笔记':'⌘ N','新建文件夹':'⌘ ⇧ N','全库搜索':'⌘ K','打开笔记库':'⌘ O','打开文件':'⌘ ⇧ O','另存为':'⌘ ⇧ S','显示笔记库':'⌘ 1','刷新笔记库':'⌘ R','专注模式':'⌘ ⇧ F','切换源码':'⌘ /','粗体 / 斜体':'⌘ B / ⌘ I','高亮块':'⌘ ⇧ H','访问链接':'⌘ + 点击'}).map(([k,v])=><div className="shortcut" key={k}>{k}<kbd>{shortcut(v)}</kbd></div>)}
      {modal.hint&&<input autoFocus value={value} onChange={e=>input(e.target.value)} placeholder={modal.hint}/>}
      {type==='tag'&&<div className="taglist">{[...new Set([...n.tags,...tags])].map(t=><button type="button" key={t} className={'tag '+(n.tags.includes(t)?'marked':'')} style={{'--color':color(t)}} onClick={()=>updateTag(t)}>{n.tags.includes(t)?<Check/>:<Hash/>}{t}</button>)}</div>}
      {err&&<p>{err}</p>}
      {!['folder','move'].includes(type)&&<div className="confirm"><button>{type==='input'?'创建':type==='removeMap'?'删除导图':type==='purge'?'确认移除':'完成'}</button></div>}
    </form>
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
