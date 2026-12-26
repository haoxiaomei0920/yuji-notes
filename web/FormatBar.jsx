import {shortcut} from './platform'
import React,{useLayoutEffect,useState} from 'react'
import {inkStyle} from './paint'
import {Baseline,Highlighter,Table2,Network,Bold,Italic,Strikethrough,Code,List,ListOrdered,SquareCheckBig,TextQuote,Minus,
  Link2,Image,Undo2,Redo2,Type,Heading1,Heading2,Heading3,Heading4,Heading5,Heading6,
  Lightbulb,SquareCode,ChevronDown,Check,Plus,X} from 'lucide-react'
import {format,toolbarState,linkFields,setLink} from './format'

const headings=[
  ['plain','正文',Type],['h1','一级标题',Heading1],['h2','二级标题',Heading2],
  ['h3','三级标题',Heading3],['h4','四级标题',Heading4],['h5','五级标题',Heading5],['h6','六级标题',Heading6]
]
const inline=[['bold','加粗',Bold,'⌘B'],['italic','斜体',Italic,'⌘I'],['strike','删除线',Strikethrough],['inline','行内代码',Code]]
const accents=[['color','字体颜色',Baseline],['mark','重点标记',Highlighter,'⌘⇧M']]
const blocks=[['bullet','无序列表',List],['number','有序列表',ListOrdered],['task','待办清单',SquareCheckBig],['quote','引用',TextQuote],['callout','高亮块',Lightbulb,'⌘⇧H']]
const media=[['link','插入链接',Link2],['image','插入图片',Image]]
const history=[['undo','撤销',Undo2,'⌘Z'],['redo','重做',Redo2,'⇧⌘Z']]
const insert=[['table','表格',Table2],['code','代码块',SquareCode],['rule','分隔线',Minus],['mindmap','思维导图',Network]]

export const formatActions=Object.fromEntries(
  [...headings,...inline,...accents,...blocks,...media,...insert].map(([key,label,Icon])=>[key,{label,Icon}])
)

export function runFormat(view,id,{popup,upload,dialog,openMind}){
  popup('')
  if(!view||view.state.readOnly)return
  if(id==='color'){
    const anchor=document.querySelector('.fmt-color')||view.coordsAtPos(view.state.selection.main.head)
    return dialog({type:'color',anchor,value:toolbarState(view.state).ink,view})
  }
  if(id==='table')return dialog({type:'table',view})
  if(id==='mindmap')return openMind(view)
  if(id==='image')return upload.current.click()
  if(id==='link'){
    const fields=linkFields(view.state)
    if(/[\r\n]/.test(fields.label))return dialog({type:'info',heading:'请选择一行内的文字',desc:'链接只能放在一个段落里。请缩小选区，或把光标放在想插入链接的位置。'})
    return dialog({type:'link',view,fields})
  }
  view.focus()
  format(view,id)
}

export function FormatBar({openMind,editor,watch,upload,menu,popup,dialog}){
  const [state,update]=useState({})
  useLayoutEffect(()=>{
    const refresh=s=>{
      const next=toolbarState(s)
      update(prev=>JSON.stringify(next)===JSON.stringify(prev)?prev:next)
    }
    watch.current=refresh
    if(editor.current)refresh(editor.current.state)
    return ()=>{watch.current=null}
  },[])
  const heading=headings.find(([id])=>id===state.heading)||headings[0]
  const trigger=id=>runFormat(editor.current,id,{popup,upload,dialog,openMind})
  const disabled=id=>['undo','redo'].includes(id)&&!state[id]
  function icon([id,name,Icon,keys]){
    const toggle=inline.concat(blocks,accents).some(([k])=>k===id)
    return <button key={id} className={'fmt fmt-'+id+(id==='color'&&state.ink?' ink-text':'')} style={id==='color'?inkStyle(state.ink):undefined} aria-label={name}
      disabled={disabled(id)} aria-pressed={toggle?!!state[id]:undefined}
      data-hint={name+(keys?'  '+shortcut(keys):'')} onClick={()=>trigger(id)}><Icon/></button>
  }
  function dropdown(key,label,items){
    const open=menu===key,style=key==='style'
    return <div className={'fmt-dropdown '+key}>
      <button className="fmt selector" aria-label={style?'段落样式':'更多排版'}
        aria-expanded={open} onClick={()=>popup(open?'':key)}>
        {!style&&<Plus/>}{label}<ChevronDown/>
      </button>
      {open&&<div className="pop">
        {items.map(([id,name,Icon])=><button key={id} className={'action option-'+id}
          disabled={disabled(id)} aria-label={name} onClick={()=>trigger(id)}>
          <Icon/>{name}{(style?heading[0]===id:state[id]&&!['undo','redo'].includes(id))&&<Check className="tail"/>}
        </button>)}
      </div>}
    </div>
  }
  return <div className="format-box">
    <div className="format-bar" role="toolbar" aria-label="正文排版"
      onMouseDown={e=>{if(e.target.closest('button'))e.preventDefault()}}>
      {dropdown('style',heading[1],headings)}<i/>
      {inline.map(icon)}{accents.map(icon)}<i/>
      {blocks.map(icon)}<i/>
      {media.map(icon)}
      {insert.map(icon)}
      {dropdown('insert','更多',[inline[2],inline[3],blocks[3],...media,...history,blocks[1],blocks[0],blocks[2]])}
      <span className="fmt-space"/>
      {history.map(icon)}
    </div>
  </div>
}

export function LinkDialog({modal,dialog}){
  const {view,fields}=modal
  const [label,setLabel]=useState(fields.label),[url,setURL]=useState(fields.url)
  const [error,warn]=useState('')
  function close(){
    dialog(null)
    view.focus()
  }
  function save(e){
    e.preventDefault()
    let href=url.trim()
    // An existing relative link between local notes must never become a web URL.
    if(!fields.existing||href!==fields.url){
      if(!/^[a-z]+:\/\//i.test(href))href='https://'+href
      try{
        const parsed=new URL(href)
        if(!['https:','http:'].includes(parsed.protocol)||!parsed.hostname||/^\.+$/.test(parsed.hostname)||/[\r\n]/.test(url))throw Error()
      }catch{return warn('请填写有效的网页地址')}
    }
    const text=label.trim()||url.trim()
    if(/[\r\n\[\]]/.test(text))return warn('请使用单行文字，去掉方括号')
    href=href.replaceAll(' ','%20').replaceAll('(','%28').replaceAll(')','%29')
    setLink(view,{...fields,label:text,url:href})
    close()
  }
  return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
    <form className="link-dialog" onSubmit={save}>
      <h3>{fields.existing?'编辑链接':'插入链接'}</h3>
      <button className="x" type="button" aria-label="关闭" onClick={close}><X/></button>
      <label>显示文字<input value={label} onChange={e=>setLabel(e.target.value)} placeholder="留空使用网址"/></label>
      <label>网页地址<input autoFocus required value={url} onChange={e=>setURL(e.target.value)} placeholder="https://example.com"/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="confirm">
        {fields.existing&&<button className="unlink" type="button" onClick={()=>{setLink(view,{...fields,url:''});close()}}>移除链接</button>}
        <button type="button" className="cancel" onClick={close}>取消</button>
        <button>{fields.existing?'保存':'插入'}</button>
      </div>
    </form>
  </div>
}
