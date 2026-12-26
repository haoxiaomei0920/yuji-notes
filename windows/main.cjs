const {app,BrowserWindow,Menu,dialog,ipcMain,shell,clipboard,session}=require('electron')
const fs=require('node:fs/promises')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {Store,atomic,config,exists,markdown,identity,regular}=require('./storage.cjs')

const index=path.join(__dirname,'ui','index.html')
const filters=[{name:'Markdown 文稿',extensions:['md','markdown']}]
const pages=new Map()
const files=new Map()
const args=(argv,dir)=>argv.filter(x=>!x.startsWith('-')&&markdown(x)).map(x=>path.resolve(dir,x))
let main,cache,prefs,settings,initial=[],opening=Promise.resolve()

function error(e){
  dialog.showErrorBox('屿记',e.message||String(e))
}
function show(page){
  if(page.win.isMinimized())page.win.restore()
  page.win.show()
  page.win.focus()
}
function send(page,cmd,action='command'){
  if(page.loaded||page.ready&&action==='command')page.win.webContents.send('yuji-action',action,cmd)
  else page.waiting.push([action,cmd])
}
function menu(page){
  const win=page.win,single=!!page.store?.file
  const item=(label,accelerator,cmd)=>({label,accelerator,click:()=>{
    if(['new','folder','search','library'].includes(cmd)){
      if(!main)createLibrary().catch(error)
      if(main){show(main);if(cmd!=='library')send(main,cmd)}
    }else send(page,cmd)
  }})
  const recent=prefs.recent.map(file=>({label:file.replaceAll('&','&&'),click:()=>openFiles([file])}))
  const sep={type:'separator'}
  const template=[
    {label:'文件(&F)',submenu:[
      item('新建笔记','Ctrl+N','new'),item('新建文件夹','Ctrl+Shift+N','folder'),sep,
      ...(!single?[item('打开笔记库…','Ctrl+O','open')]:[]),
      item('打开 Markdown 文件…',single?'Ctrl+O':'Ctrl+Shift+O','openFile'),
      {label:'最近打开的文件',enabled:recent.length>0,submenu:[...recent,sep,{label:'清除记录',click:()=>{prefs.recent=[];persist()}}]},
      item('显示笔记库','Ctrl+1','library'),sep,
      item('保存','Ctrl+S','save'),item('另存为…','Ctrl+Shift+S','saveAs'),
      item('在资源管理器中显示',undefined,'show'),
      item('默认 Markdown 编辑器…','Ctrl+,','settings'),sep,
      {label:'关闭窗口',role:'close',accelerator:'Ctrl+W'},{label:'退出屿记',role:'quit'}]},
    {label:'编辑(&E)',submenu:[
      {label:'撤销',role:'undo'},{label:'重做',role:'redo'},sep,
      {label:'剪切',role:'cut'},{label:'复制',role:'copy'},{label:'粘贴',role:'paste'},{label:'全选',role:'selectAll'},sep,
      item('文内查找','Ctrl+F','find'),item('查找和替换','Ctrl+H','replace'),item('全库搜索','Ctrl+K','search')]},
    {label:'视图(&V)',submenu:[
      item(single?'重新载入文件':'刷新笔记库','Ctrl+R','refresh'),item('Markdown 源码','Ctrl+/','source'),
      ...(!single?[item('收起或展开侧栏','Ctrl+\\','side'),item('专注模式','Ctrl+Shift+F','focus')]:[]),
      item('深色 / 浅色',undefined,'theme'),
      {label:'放大',role:'zoomIn'},{label:'缩小',role:'zoomOut'},{label:'实际大小',role:'resetZoom'}]}
  ]
  win.setMenu(Menu.buildFromTemplate(template))
}

let saving=Promise.resolve()
function persist(){
  const text=JSON.stringify(prefs)
  saving=saving.then(()=>atomic(settings,text)).catch(error)
  for(const page of pages.values())menu(page)
}
function remember(file){
  prefs.recent=[file,...prefs.recent.filter(f=>identity(f)!==identity(file))].slice(0,12)
  persist()
}
function createPage(store){
  const single=!!store?.file
  const size=require('electron').screen.getPrimaryDisplay().workAreaSize
  const win=new BrowserWindow({
    width:Math.min(size.width,single?1020:1340),height:Math.min(size.height,860),
    minWidth:single?640:820,minHeight:540,show:false,backgroundColor:'#ffffff',
    title:single?path.basename(store.file):'屿记',icon:path.join(__dirname,'Yuji.ico'),
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
      preload:path.join(__dirname,'preload.cjs'),additionalArguments:single?['--yuji-document']:[]}
  })
  const page={win,store,waiting:[],loaded:false}
  const wc=win.webContents,id=wc.id
  pages.set(id,page)
  if(single)files.set(identity(store.file),page)
  else main=page
  menu(page)
  win.on('page-title-updated',e=>e.preventDefault())
  wc.on('will-navigate',e=>e.preventDefault())
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('did-start-loading',()=>{page.loaded=false;page.ready=false})
  wc.on('render-process-gone',()=>{if(!win.isDestroyed())wc.reload()})
  win.on('close',async e=>{
    if(page.allowClose)return
    e.preventDefault()
    if(page.closing)return
    page.closing=true
    const ok=await wc.executeJavaScript('window.closeEditor ? window.closeEditor() : true').catch(()=>false)
    if(!ok){
      const choice=await dialog.showMessageBox(win,{type:'warning',message:'尚有修改未保存，仍然关闭吗？',buttons:['取消','仍然关闭'],cancelId:0})
      if(!choice.response){quitting=false;page.closing=false;return}
    }
    await saving
    if(!single && files.size && !quitting){win.hide();page.closing=false;return}
    page.allowClose=true
    win.close()
  })
  win.on('closed',()=>{
    pages.delete(id)
    if(single){
      files.delete(identity(store.file))
      if(main&&!files.size&&!main.win.isVisible()&&!quitting)main.win.close()
    }else main=null
  })
  win.loadFile(index).catch(error)
  return page
}
async function createLibrary(){
  const dir=prefs.root||path.join(app.getPath('documents'),'屿记')
  try{
    if(!prefs.root&&!await exists(dir)){
      await fs.cp(path.join(__dirname,'samples'),dir,{recursive:true,force:false,errorOnExist:true})
    }
    return createPage(await Store.open(dir,cache))
  }catch(e){
    const page=createPage(null)
    page.problem='上次的笔记库无法访问。'+e.message
    return page
  }
}
async function openFile(input){
  const file=await fs.realpath(input)
  if(!markdown(file))throw Error('仅支持 .md 或 .markdown 文件')
  await regular(file)
  const known=files.get(identity(file))
  if(known){show(known);send(known,'check');return}
  if(main?.store?.libraryNote(file)){
    show(main)
    send(main,main.store.relative(file),'show-note')
  }else{
    if(main?.store?.relative(file).toLowerCase().startsWith('.yuji/trash/'))throw Error('请先恢复废纸篓中的笔记')
    const store=await Store.open(file,cache,true)
    await store.read(file)
    show(createPage(store))
  }
  remember(file)
}
function openFiles(inputs){
  opening=opening.then(async()=>{
    if(!inputs.length&&main)show(main)
    for(const input of inputs){
      try{await openFile(input)}catch(e){if(!files.size&&main)show(main);error(e)}
    }
  })
  return opening
}
async function host(page,a){
  const {win,store}=page
  const {op}=a
  switch(op){
    case 'ready':page.ready=true;return false
    case 'loaded':
      page.loaded=true
      for(const [act,data] of page.waiting.splice(0))send(page,data,act)
      return true
    case 'theme':win.setBackgroundColor(a.dark?'#1e2324':'#ffffff');return true
    case 'drag':return true
    case 'library':if(main)show(main);return true
    case 'settings':{
      const r=await dialog.showMessageBox(win,{message:'默认 Markdown 编辑器',detail:'可在资源管理器中右键单击 .md 或 .markdown 文件，选择「打开方式 → 选择其他应用」，找到 Yuji.exe 并选择「始终」。也可以前往系统设置查看当前关联。',buttons:['完成','打开默认应用设置'],cancelId:0})
      if(r.response===1&&process.platform==='win32')await shell.openExternal('ms-settings:defaultapps')
      return true
    }
    case 'copyOutline':clipboard.writeText(a.text);return true
    case 'link':{
      const url=new URL(a.url)
      if(['https:','http:'].includes(url.protocol))await shell.openExternal(url.href)
      return true
    }
    case 'open':{
      if(store?.file)throw Error('请从主窗口切换笔记库')
      const r=await dialog.showOpenDialog(win,{title:'打开笔记库',properties:['openDirectory','createDirectory']})
      if(r.canceled)return false
      const next=await Store.open(r.filePaths[0],cache)
      if([...files.values()].some(p=>next.libraryNote(p.store.file)))throw Error('请先关闭该目录下已打开的独立文稿')
      const result=await next.perform({op:'scan'})
      page.store=next;prefs.root=next.root;persist()
      return result
    }
    case 'openFile':{
      const r=await dialog.showOpenDialog(win,{filters,properties:['openFile','multiSelections']})
      if(!r.canceled)await openFiles(r.filePaths)
      return true
    }
  }
  if(!store)throw Error(page.problem)
  if(op==='show'){
    if(!store.file&&!a.path)await shell.openPath(store.root)
    else shell.showItemInFolder(store.file||await store.resolve(a.path,true))
    return true
  }
  if(op==='relative'&&store.file){
    await openFiles([await store.resolve(a.path)])
    return true
  }
  if(op==='saveAs'||op==='importFile'){
    const src=await store.note(a.path)
    if(typeof a.raw!=='string')throw Error('缺少正文')
    let dest
    if(op==='importFile'){
      if(!store.file||!main?.store)throw Error('请先打开笔记库')
      const name=path.basename(src).replace(/^\./,'导入-.')
      const note=await main.store.perform({op:'create',path:name,raw:a.raw})
      dest=await main.store.note(note.path)
    }else{
      const r=await dialog.showSaveDialog(win,{filters,defaultPath:src})
      if(r.canceled)return false
      dest=r.filePath
      if(!markdown(dest))throw Error('请使用 .md 或 .markdown 扩展名')
      if(identity(src)===identity(dest)||files.has(identity(dest)))throw Error('文件已打开，请选择其他文件名')
      if(await exists(dest))await regular(dest)
      await atomic(dest,a.raw)
    }
    await openFiles([dest])
    return path.basename(dest)
  }
  const result=await store.perform(a)
  if(op==='save'&&store.file&&result.conflict){
    for(const [key,p] of files)if(p===page)files.delete(key)
    files.set(identity(store.file),page)
    win.setTitle(path.basename(store.file))
    remember(store.file)
  }
  return result
}
let quitting=false
async function start(){
  await app.whenReady()
  if(process.platform==='win32')app.setAppUserModelId('studio.yuji.markdown')
  session.defaultSession.setPermissionRequestHandler((wc,permission,cb)=>cb(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  ipcMain.handle('vault',async(e,a)=>{
    const page=pages.get(e.sender.id)
    if(!page||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url!==pathToFileURL(index).href)return {error:'请求无效'}
    try{return {value:await host(page,a)}}
    catch(err){return {error:err.message}}
  })
  cache=path.join(app.getPath('userData'),'Index')
  await fs.mkdir(cache,{recursive:true})
  settings=path.join(app.getPath('userData'),'preferences.json')
  prefs=await config(settings,{recent:[]})
  await createLibrary()
  await openFiles(initial)
}
if(app.requestSingleInstanceLock()){
  app.on('second-instance',(_,argv,dir)=>{
    const inputs=args(argv.slice(1),dir)
    if(main)openFiles(inputs);else initial.push(...inputs)
  })
  app.on('window-all-closed',()=>app.quit())
  app.on('before-quit',()=>{quitting=true})
  initial=args(process.argv.slice(1),process.cwd())
  start().catch(e=>{error(e);app.exit(1)})
}else app.quit()
