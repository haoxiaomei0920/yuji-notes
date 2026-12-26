import React,{useLayoutEffect,useRef} from 'react'
import {Check,RotateCcw} from 'lucide-react'
import {inks,inkStyle} from './paint'
import {createPortal} from 'react-dom'

export function Colors({anchor,value,choose,close}){
  const panel=useRef()
  useLayoutEffect(()=>{
    const el=panel.current
    const rect=anchor?.getBoundingClientRect?.()||anchor
    const left=rect?(rect.left+rect.right-el.offsetWidth)/2:(innerWidth-el.offsetWidth)/2
    el.style.left=Math.min(innerWidth-el.offsetWidth-14,Math.max(14,left))+'px'
    el.style.top=(rect?(rect.bottom+el.offsetHeight+12>innerHeight?rect.top-el.offsetHeight-6:rect.bottom+6):92)+'px'
    const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close()}}
    window.addEventListener('keydown',escape,true)
    return ()=>window.removeEventListener('keydown',escape,true)
  },[])
  return createPortal(<div className="color-back" onMouseDown={e=>{e.preventDefault();if(e.target===e.currentTarget)close()}}>
    <div role="dialog" aria-label="选择字体颜色" className="color-panel pop" ref={panel}>
      <strong>字体颜色</strong>
      <div className="swatches">{inks.map(([id,name])=>
        <button key={id} aria-label={name} aria-pressed={value===id} onClick={()=>choose(id)}>
          <span className="ink-text" style={inkStyle(id)}>A</span>{name}{value===id&&<Check/>}
        </button>)}</div>
      <button className="reset-color" onClick={()=>choose('default')}><RotateCcw/>恢复默认颜色</button>
    </div>
  </div>,document.body)
}
