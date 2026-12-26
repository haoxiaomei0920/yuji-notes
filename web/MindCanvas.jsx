import {shortcut} from './platform'
import React,{useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import MindElixir from 'mind-elixir'
import 'mind-elixir/style.css'
import {Colors} from './Colors'
import {inkById} from './paint'
import {Baseline,Highlighter,Network,Check,Plus,Minus,Focus,Undo2,Redo2,Trash2,Pencil,GitBranch,
  ChevronsDownUp,ChevronsUpDown,CornerDownRight,Scan,Copy,ListTree} from 'lucide-react'
import {cleanTree,mapTopics,limits} from './mindmap'
import {extendMapDrag} from './mapDrag'
import {branches} from './MapPreview'

function theme(dark){
  const base=dark?MindElixir.DARK_THEME:MindElixir.THEME
  return {...base,name:'Yuji',palette:branches,cssVar:{...base.cssVar,
    '--bgcolor':'transparent','--root-bgcolor':'#248673','--root-radius':'14px',
    '--root-color':'white','--main-radius':'10px','--main-border':'1.5px solid var(--branch-color, #7ca59b)',
    '--main-color':'var(--ink)','--color':'var(--body)','--main-bgcolor':'var(--paper)',
    '--selected':'#4bb6a0','--topic-padding':'5px 10px','--main-gap-y':'28px',
    '--main-gap-x':'54px','--node-gap-y':'10px','--node-gap-x':'26px'}}
}

const layoutOf=m=>m.direction===MindElixir.DOWN?'row':'right'
function arrange(m,layout){
  const selected=m.currentNode?.nodeObj.id||m.nodeData.id
  if(layout==='row')m.initDown()
  else m.initRight()
  m.selectNode(m.findEle(selected))
  m.scaleFit()
}

export function MindCanvas({session,controller,dark}){
  const [palette,pick]=useState(null)
  function appearance({ink,important},root){
    const color=inkById[ink]?.[dark?3:2]
    return {metadata:{ink,important},style:{
      color:color||(important?'var(--body)':''),
      backgroundColor:important?'var(--mark-bg)':root&&color?'var(--paper)':'',
      fontWeight:important?'650':'',borderColor:root&&color?'var(--accent)':''
    }}
  }
  function prepare(node,root=true){
    Object.assign(node,appearance(node,root))
    delete node.ink;delete node.important
    node.children?.forEach(n=>prepare(n,false))
    return node
  }
  const host=useRef(),engine=useRef(),ready=useRef(false),closing=useRef(false)
  const [zoom,setZoom]=useState(100),[error,warn]=useState(''),[confirm,ask]=useState(false)
  const [state,setState]=useState({count:0,layout:session.map.layout})
  const [status,setStatus]=useState('正在打开…')
  const [message,info]=useState('')
  const timer=useRef()
  function say(text){info(text);clearTimeout(timer.current);timer.current=setTimeout(()=>info(''),2200)}

  useLayoutEffect(()=>{
    const parent=document.getElementById('root')
    parent.inert=true
    const mind=new MindElixir({el:host.current,theme:theme(dark),
      direction:session.map.layout==='row'?MindElixir.DOWN:MindElixir.RIGHT,mouseSelectionButton:2,
      keypress:true,contextMenu:false,toolBar:false,editable:true,newTopicName:'新主题',
      alignment:'nodes',allowUndo:true,scaleMin:.05,scaleMax:2.5})
    engine.current=mind
    let alive=true,editedId=null,seq=0,unsubscribe,removeDrag
    let initial='',last='',dirty=false
    function currentTree(){
      const input=mind.container.querySelector('#input-box')
      const text=input?.innerText.trim()
      return cleanTree(mind.nodeData,input&&text?{id:editedId,topic:text}:null)
    }
    function inspect(){
      if(!alive||!ready.current)return
      const node=mind.currentNode?.nodeObj
      setState({count:mapTopics(mind.nodeData).length,root:!node?.parent,layout:layoutOf(mind),
        selected:!!node,ink:node?.metadata?.ink,important:node?.metadata?.important,foldable:!!node?.children?.length,folded:node?.expanded===false,
        undo:mind.historyStack?.canUndo,redo:mind.historyStack?.canRedo})
    }
    async function snapshot(){
      if(!alive||!ready.current||closing.current)return
      inspect()
      let root
      try{
        root=currentTree()
        const layout=layoutOf(mind)
        const json=JSON.stringify({root,layout})
        dirty=json!==initial
        if(json===last)return
        last=json
        const order=++seq
        setStatus('正在暂存…')
        await session.draft(dirty?root:null,layout)
        if(alive&&order===seq){warn('');setStatus(dirty?'草稿已暂存':'未修改')}
      }catch(e){dirty=true;last='';warn(e.message);setStatus('暂存失败')}
    }
    function finishEdit(){
      mind.container.querySelector('#input-box')?.blur()
    }
    async function done(cancel=false,quitting=false){
      if(closing.current)return false
      if(!ready.current&&!cancel)return false
      finishEdit()
      closing.current=true
      try{
        const root=cancel?null:currentTree()
        const layout=layoutOf(mind)
        const changed=!cancel&&JSON.stringify({root,layout})!==initial
        const keep=!cancel&&(changed||(!session.replace&&!quitting))
        const ok=await session.finish(keep?root:null,layout)
        if(!ok)closing.current=false
        return ok
      }catch(e){closing.current=false;warn(e.message);return false}
    }
    function cancel(){
      finishEdit()
      snapshot()
      if(dirty)ask(true)
      else done(true)
    }
    controller.current={cancelConfirmed:()=>done(true),save:()=>done(),quit:()=>done(false,true),cancel,snapshot}
    function changed(op){
      if(op.name==='beginEdit'){editedId=op.target.id;return}
      queueMicrotask(snapshot)
    }
    function paste(e){
      // Only accept normal plain text while editing a topic. The library's
      // internal clipboard payload can include HTML and external resources.
      e.stopPropagation()
      if(e.target.id!=='input-box')e.preventDefault()
    }
    function onKey(e){
      if(!ready.current||closing.current||e.isComposing||e.keyCode===229)return
      if(e.target.id==='input-box'||document.querySelector('.color-panel'))return
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation()
        if(document.querySelector('.map-confirm'))ask(false)
        else cancel()
        return
      }
      if(document.querySelector('.map-confirm'))return
      // The library otherwise switches to untracked left/side layouts.
      if((e.metaKey||e.ctrlKey)&&e.key.startsWith('Arrow')){
        e.preventDefault();e.stopPropagation();return
      }
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
        e.preventDefault();e.stopPropagation();action(e.shiftKey?'redo':'undo')
      }else if(e.key==='Tab'||e.key==='Enter'){
        if(e.target.closest('button'))return
        e.preventDefault();e.stopPropagation()
        action(e.key==='Tab'||!mind.currentNode?.nodeObj.parent?'child':'sibling')
      }else if(e.key==='Backspace'||e.key==='Delete'){
        e.preventDefault();e.stopPropagation();action('delete')
      }
    }
    mind.init({nodeData:prepare(cleanTree(session.map.root))}).then(err=>{
      if(!alive)return
      if(err)throw err
      initial=last=JSON.stringify({root:currentTree(),layout:layoutOf(mind)})
      ready.current=true
      mind.bus.addListener('operation',changed)
      mind.bus.addListener('scale',n=>setZoom(Math.round(n*100)))
      for(const event of ['selectNodes','unselectNodes','selectNewNode'])
        mind.bus.addListener(event,()=>queueMicrotask(inspect))
      mind.historyStack.register('layout',(entry,op)=>arrange(mind,op==='undo'?entry.before:entry.after))
      unsubscribe=mind.historyStack.subscribe(()=>queueMicrotask(snapshot))
      removeDrag=extendMapDrag(mind)
      mind.container.addEventListener('input',snapshot)
      // Escape may restore a topic without emitting an input or finishEdit event.
      mind.container.addEventListener('blur',e=>{
        if(e.target.id==='input-box')queueMicrotask(snapshot)
      },true)
      mind.container.addEventListener('paste',paste,true)
      window.addEventListener('keydown',onKey,true)
      mind.container.focus()
      mind.selectNode(mind.findEle(mind.nodeData.id))
      mind.scaleFit()
      setStatus(session.replace?'未修改':'新导图')
      inspect()
    }).catch(e=>{if(alive){warn(e.message);setStatus('无法加载')}})
    return ()=>{
      alive=false;ready.current=false
      clearTimeout(timer.current)
      controller.current=null
      parent.inert=false
      window.removeEventListener('keydown',onKey,true)
      removeDrag?.()
      unsubscribe?.()
      mind.destroy()
    }
  },[])

  async function action(id){
    const m=engine.current
    if(!ready.current||closing.current)return
    m.container.querySelector('#input-box')?.blur()
    const node=m.currentNode||m.findEle(m.nodeData.id)
    m.container.focus({preventScroll:true})
    try{
      if(['child','sibling'].includes(id)&&mapTopics(m.nodeData).length>=limits.nodes)return say('已达 600 个节点')
      if(id==='child')await m.addChild(node)
      if(id==='sibling'&&node.nodeObj.parent)await m.insertSibling('after',node)
      if(id==='mark'||id==='default'||Object.hasOwn(inkById,id)){
        const meta={...node.nodeObj.metadata}
        if(id==='mark')meta.important=!meta.important
        else meta.ink=id==='default'?undefined:id
        await m.reshapeNode(node,appearance(meta,!node.nodeObj.parent))
      }
      if(id==='rename')await m.beginEdit(node)
      if(id==='fold'&&node.nodeObj.parent)m.expandNode(node,node.nodeObj.expanded===false)
      if(id==='delete'&&node.nodeObj.parent)await m.removeNodes([node])
      if(id==='undo'||id==='redo')m[id]()
      if((id==='row'||id==='right')&&layoutOf(m)!==id){
        const before=layoutOf(m)
        arrange(m,id)
        m.historyStack.push('layout',before,id)
      }
      if(id==='center')m.toCenter()
      if(id==='fit')m.scaleFit()
      if(id==='reset'){m.scale(1);m.toCenter()}
      if(id==='in'||id==='out')m.scale(Math.max(.05,Math.min(2.5,m.scaleVal+(id==='in'?.1:-.1))))
      if(id==='copy'){
        const outline=[]
        function walk(n,depth){outline.push('  '.repeat(depth)+'- '+n.topic.replace(/\n/g,' '));n.children?.forEach(c=>walk(c,depth+1))}
        walk(m.nodeData,0)
        await session.copy(outline.join('\n'))
        say('已复制为 Markdown 列表')
      }
      controller.current?.snapshot()
    }catch(e){warn(e.message)}
  }
  const tool=(id,label,Icon,disabled=false,hot='',show=false)=>
    <button type="button" aria-label={label} title={label+(hot?'  '+shortcut(hot):'')} disabled={disabled}
      onMouseDown={e=>e.preventDefault()} onClick={()=>action(id)}><Icon/>{show&&label}</button>
  return createPortal(<div className="mind-screen" role="dialog" aria-modal="true" aria-label="编辑思维导图">
    <header>
      <span className="mind-badge"><Network/></span><b>思维导图</b><i/>
      <span className="mind-origin">{session.title}</span>
      <div className="mind-layout" role="group" aria-label="导图布局">
        {[['right','向右展开',ListTree],['row','同级并排',Network]].map(([id,label,Icon])=>
          <button key={id} aria-label={label} aria-pressed={state.layout===id}
            onMouseDown={e=>e.preventDefault()} onClick={()=>action(id)}><Icon/>{label}</button>)}
      </div>
      <small>{status}</small>
      <button className="mind-cancel" onClick={()=>controller.current.cancel()}>取消</button>
      <button className="mind-done" disabled={!state.count} onClick={()=>controller.current.save()}><Check/>完成</button>
    </header>
    <section className="mind-stage">
      <div className="mind-board" ref={host}/>
      <div className="mind-tools">
        {tool('undo','撤销导图操作',Undo2,!state.undo,'⌘Z')}
        {tool('redo','重做导图操作',Redo2,!state.redo,'⇧⌘Z')}<i/>
        {tool('child','子主题',CornerDownRight,false,'Tab',true)}
        {tool('sibling','同级主题',GitBranch,state.root,'Enter',true)}
        {tool('rename','重命名',Pencil,!state.selected,'双击',true)}
        <button aria-label="字体颜色" title="字体颜色" disabled={!state.selected} style={{color:inkById[state.ink]?.[dark?3:2]}}
          onMouseDown={e=>e.preventDefault()} onClick={e=>pick(e.currentTarget)}><Baseline/></button>
        <button aria-label="重点标记" title="重点标记" disabled={!state.selected} aria-pressed={!!state.important}
          onMouseDown={e=>e.preventDefault()} onClick={()=>action('mark')}><Highlighter/></button>
        {tool('fold',state.folded?'展开分支':'折叠分支',state.folded?ChevronsUpDown:ChevronsDownUp,state.root||!state.foldable)}
        {tool('delete','删除节点',Trash2,state.root,'Delete')}<i/>
        {tool('copy','复制为列表',Copy,false,'',true)}
      </div>
      <div className="map-help">{state.count} 个节点 <i/> 拖动空白处平移　拖到主题{state.layout==='row'?'左右':'上下'}排序　拖到节点上设为子主题</div>
      <div className="mind-zoom">
        {tool('out','缩小',Minus)}<button onClick={()=>action('reset')} title="恢复 100%">{zoom}%</button>
        {tool('in','放大',Plus)}<i/>{tool('center','居中',Focus)}{tool('fit','适应画布',Scan)}
      </div>
      {(error||message)&&<div className="map-message" role="status">{error||message}</div>}
    </section>
    {palette&&<Colors anchor={palette} value={state.ink} choose={id=>{pick(null);action(id)}} close={()=>pick(null)}/>}
    {confirm&&<div className="overlay map-confirm"><form onSubmit={e=>e.preventDefault()}>
      <h3>放弃本次导图修改？</h3><p>原笔记会保持不变。</p>
      <div className="confirm"><button type="button" onClick={()=>ask(false)}>继续编辑</button>
        <button type="button" className="cancel" onClick={()=>controller.current.cancelConfirmed()}>放弃修改</button>
      </div>
    </form></div>}
  </div>,document.body)
}
