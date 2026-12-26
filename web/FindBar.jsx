import React,{useLayoutEffect,useRef,useState,useMemo} from 'react'
import {ArrowDown,ArrowUp,ChevronDown,ChevronRight,X} from 'lucide-react'
import {EditorView,Decoration} from '@codemirror/view'
import {StateField,StateEffect} from '@codemirror/state'
import {isolateHistory} from '@codemirror/commands'
import {findText} from './find.js'

const highlight=StateEffect.define()
export const findMarks=StateField.define({
  create:()=>Decoration.none,
  update:(value,tr)=>{
    for(const effect of tr.effects)if(effect.is(highlight))return effect.value
    return tr.docChanged?Decoration.none:value
  },
  provide:field=>EditorView.decorations.from(field)
})

export function FindBar({note,editor,request,source,close,notify}){
  const search=useRef(),scroll=useRef(false)
  const [text,query]=useState(request.text)
  const [swap,expand]=useState(request.replace)
  const [sub,replace]=useState('')
  const [exact,matchCase]=useState(false)
  const [position,jump]=useState(0)
  const body=note.body
  const hits=useMemo(()=>findText(body,text,exact,source),[body,text,exact,source])
  const at=Math.max(0,hits.findIndex(x=>x.from>=position))
  const selected=hits[at]
  function seek(pos){
    scroll.current=true
    jump(pos)
  }
  useLayoutEffect(()=>{
    search.current.focus()
    search.current.select()
    if(request.text)query(request.text)
    if(request.replace)expand(true)
    seek(request.from)
  },[request])
  useLayoutEffect(()=>{
    const view=editor.current
    return ()=>{if(view&&editor.current===view)view.dispatch({effects:highlight.of(Decoration.none)})}
  },[])
  useLayoutEffect(()=>{
    const view=editor.current
    if(!view||view.state.doc.toString()!==body)return
    const marks=hits.map(({from,to},i)=>Decoration.mark({class:i===at?'find-current':'find-match'}).range(from,to))
    const effects=[highlight.of(Decoration.set(marks))]
    if(selected&&scroll.current)effects.push(EditorView.scrollIntoView(selected.from,{y:'center'}))
    scroll.current=false
    view.dispatch({effects})
  },[hits,position,request])
  function step(direction){
    if(!selected)return
    const next=hits[(at+hits.length+direction)%hits.length]
    if(next===selected)editor.current.dispatch({effects:EditorView.scrollIntoView(next.from,{y:'center'})})
    else seek(next.from)
  }
  function apply(all){
    const v=editor.current
    if(!selected||v.state.readOnly||v.state.doc.toString()!==body)return
    const changes=(all?hits:[selected]).map(({from,to})=>({from,to,insert:sub}))
    v.dispatch({changes,userEvent:'replace',annotations:isolateHistory.of('full')})
    if(all)notify('已替换 '+changes.length+' 处，可撤销')
    seek(all?0:selected.from+sub.length)
  }
  function finish(){
    const view=editor.current
    if(selected&&view.state.doc.toString()===body)view.dispatch({selection:{anchor:selected.from,head:selected.to},scrollIntoView:true})
    close()
    view.focus()
  }
  const button=(label,Icon,fn,disabled=false)=><button className="icon" type="button" title={label} aria-label={label} disabled={disabled} onClick={fn}><Icon/></button>
  return <div className="find" role="search" aria-label="文内查找" onKeyDown={e=>{
    if(e.isComposing)return
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish()}
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){
      e.preventDefault()
      if(e.target===search.current)step(e.shiftKey?-1:1)
      else apply(false)
    }
  }}>
    <div>
      {!note.trash&&button(swap?'收起替换':'展开替换',swap?ChevronDown:ChevronRight,()=>expand(!swap))}
      <div className="find-box">
        <input ref={search} aria-label="查找正文" placeholder={source?'查找源码':'查找正文'} value={text} onChange={e=>{query(e.target.value);seek(0)}}/>
        <span aria-live="polite">{text?(selected?at+1+' / '+hits.length:'无匹配'):''}</span>
        <button title="区分大小写" aria-label="区分大小写" aria-pressed={exact} onClick={()=>{matchCase(!exact);seek(0)}}>Aa</button>
      </div>
      {button('上一处',ArrowUp,()=>step(-1),!selected)}
      {button('下一处',ArrowDown,()=>step(1),!selected)}
      {button('关闭查找',X,finish)}
    </div>
    {swap&&!note.trash&&<div className="replace">
      <input aria-label="替换为" placeholder="替换为" value={sub} onChange={e=>replace(e.target.value)}/>
      <button disabled={!selected} onClick={()=>apply(false)}>替换</button>
      <button disabled={!selected} onClick={()=>apply(true)}>全部替换</button>
    </div>}
  </div>
}
