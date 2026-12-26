import React,{useLayoutEffect,useRef} from 'react'
import {createPortal} from 'react-dom'
import {Prec} from '@codemirror/state'
import {EditorView} from '@codemirror/view'
import {CornerDownLeft} from 'lucide-react'
import {formatActions,runFormat} from './FormatBar'
import {slashMatches,slashQuery} from './slash'

export function slashExtension(latest,render){
  let session=null,triggerAt=null
  function close(){
    triggerAt=null
    if(!session)return
    session=null
    render(null)
  }
  function highlight(index,keyboard=false){
    if(!session)return
    const count=session.items.length
    session={...session,index:(index+count)%count,keyboard}
    render(session)
  }
  function choose(id){
    if(!session)return
    const {view,from,to}=session
    close()
    const current=slashQuery(view.state)
    if(!current||current.from!==from||current.to!==to)return
    // Use the same formatting operations as the toolbar, at the original caret.
    view.dispatch({changes:{from,to},selection:{anchor:from},userEvent:'delete.backward'})
    runFormat(view,id,latest.current.actions)
  }
  return [
    Prec.highest(EditorView.domEventHandlers({
      keydown(e,view){
        if(!session||e.isComposing||view.composing||e.keyCode===229)return false
        if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return false
        if(!['Escape','ArrowUp','ArrowDown','Enter','Tab'].includes(e.key))return false
        e.preventDefault()
        e.stopPropagation()
        if(e.key==='Escape')close()
        else if(e.key==='ArrowUp'||e.key==='ArrowDown')highlight(session.index+(e.key==='ArrowDown'?1:-1),true)
        else choose(session.items[session.index].id)
        return true
      },
      blur(){close()},
      mousedown(){close()}
    })),
    EditorView.updateListener.of(u=>{
      if(latest.current.source||u.state.readOnly||!u.view.hasFocus)return close()
      if(!u.docChanged){
        if(u.selectionSet||u.transactions.some(t=>t.reconfigured))close()
        return
      }
      const typing=u.transactions.some(t=>t.isUserEvent('input.type'))
      const deleting=u.transactions.some(t=>t.isUserEvent('delete.backward'))
      if(!typing&&!deleting)return close()
      const q=slashQuery(u.state)
      if(!q)return close()
      let newSlash=false
      u.changes.iterChangedRanges((a,b,start,end)=>{
        if(typing&&start<=q.from&&q.from<end)newSlash=true
      })
      if(newSlash)triggerAt=q.from
      if(triggerAt!==q.from)return close()
      const items=slashMatches(q.query)
      // Keep the trigger on a typo so backspacing can bring results back.
      // No matching command means Enter behaves normally.
      if(!items.length){
        session=null
        render(null)
        return
      }
      session={...q,items,index:0,keyboard:true,view:u.view,choose,highlight,close}
      render(session)
    })
  ]
}

export function SlashMenu({session}){
  const {view,items,index,query,from,highlight,choose,keyboard,close}=session
  const box=useRef(),list=useRef()
  useLayoutEffect(()=>{
    const scroll=view.dom.closest('.scroll')
    const panel=box.current
    function position(){
      const caret=view.coordsAtPos(from)
      const bounds=scroll.getBoundingClientRect()
      if(!caret||caret.top>bounds.bottom||caret.bottom<bounds.top){close();return}
      const above=caret.top-16,below=innerHeight-caret.bottom-16
      const up=below<336&&above>below
      const maxHeight=Math.min(336,up?above:below)
      panel.style.maxHeight=maxHeight+'px'
      panel.style.left=Math.min(innerWidth-panel.offsetWidth-12,Math.max(12,caret.left-4))+'px'
      panel.style.top=(up?caret.top-panel.offsetHeight-6:caret.bottom+6)+'px'
      panel.style.visibility='visible'
    }
    // Keep IME candidate selection native, including WebKit key events sent
    // just before CodeMirror receives compositionstart.
    const composing=e=>{
      if(e.isComposing||e.keyCode===229)e.stopPropagation()
    }
    view.dom.addEventListener('keydown',composing,true)
    const outside=e=>{if(!panel.contains(e.target))close()}
    position()
    const frame=requestAnimationFrame(position)
    const observer=new ResizeObserver(position)
    observer.observe(scroll)
    scroll.addEventListener('scroll',position)
    document.addEventListener('mousedown',outside,true)
    window.addEventListener('blur',close)
    return ()=>{
      cancelAnimationFrame(frame)
      observer.disconnect()
      view.dom.removeEventListener('keydown',composing,true)
      scroll.removeEventListener('scroll',position)
      document.removeEventListener('mousedown',outside,true)
      window.removeEventListener('blur',close)
    }
  },[view,from,query,close])
  useLayoutEffect(()=>{
    const selected=list.current.children[index]
    if(keyboard)selected?.scrollIntoView({block:'nearest'})
  },[index,query,keyboard])
  return createPortal(<div ref={box} className="slash-panel"
    onMouseDown={e=>e.preventDefault()}>
    <div className="slash-title">{query?'匹配操作':'快捷操作'}<span>{query?items.length+' 项':'输入名称或拼音筛选'}</span></div>
    <div className="slash-items" role="listbox" aria-label="快捷操作" ref={list}>
      {items.map(({id,shortcut},i)=>{
        const {Icon,label}=formatActions[id]
        return <button type="button" key={id} role="option" aria-selected={i===index}
          data-command={id} tabIndex={-1} onMouseMove={()=>{if(i!==index)highlight(i)}}
          onClick={()=>choose(id)}>
          <Icon/>{label}<kbd>/{shortcut}</kbd>
        </button>
      })}
    </div>
    <div className="slash-foot"><span>↑ ↓ 选择</span><span><CornerDownLeft/> 确认</span><span>Esc 关闭</span></div>
  </div>,document.body)
}
