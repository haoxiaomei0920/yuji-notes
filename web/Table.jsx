import React,{useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Table2,Pencil,Trash2,Plus,Minus,AlignLeft,AlignCenter,AlignRight,Check} from 'lucide-react'
import {isolateHistory} from '@codemirror/commands'
import {grid,fromTSV,pasteGrid,tableEdit,tableText} from './tableModel.js'
import {paintRuns,inkStyle} from './paint'

export function CellText({text}){
  return paintRuns(text).runs.map((r,i)=><span key={i} className={(r.ink?'ink-text ':'')+(r.mark?'important':'')} style={inkStyle(r.ink)}>{r.text}</span>)
}
export function TablePreview({table,open,readonly}){
  return <>
    <div className="map-caption"><Table2/>表格<span>{table.cells.length} 行 × {table.align.length} 列</span>
      {!readonly&&<button aria-label="编辑表格" onClick={()=>open(0,0)}><Pencil/>编辑</button>}
    </div>
    <div className="grid-scroll"><table style={{minWidth:table.align.length*100}}><tbody>
      {table.cells.map((row,i)=><tr key={i}>{row.map((text,j)=>{
        const Cell=i===0?'th':'td'
        return <Cell key={j} style={{textAlign:table.align[j]}} onClick={readonly?undefined:()=>open(i,j)}><CellText text={text}/></Cell>
      })}</tr>)}
    </tbody></table></div>
  </>
}

export function TableDialog({modal,dialog,controller,flush}){
  const {view,block,r=0,c=0}=modal
  const [table,set]=useState(()=>{
    const {from,to}=view.state.selection.main
    const text=view.state.sliceDoc(from,to)
    return block?.table||(text.includes('\t')?fromTSV(text):grid())
  })
  const [pos,select]=useState([r,c]),[error,warn]=useState(''),[confirm,ask]=useState(null)
  const [row,col]=pos,{cells,align}=table
  const initial=useRef(table),host=useRef(),doc=useRef(view.state.doc)
  const dirty=table!==initial.current
  const focus=(i,j)=>requestAnimationFrame(()=>{
    const el=host.current?.rows[i]?.cells[j]?.firstChild
    el?.focus();el?.select()
  })
  function close(){
    dialog(null)
    requestAnimationFrame(()=>{if(view.dom.isConnected)view.focus()})
  }
  function cancel(){if(dirty)ask('discard');else close()}
  async function finish(remove=false,quit=false){
    try{
      if(!view.dom.isConnected||view.state.doc!==doc.current)throw Error('笔记已变化，请重新打开表格')
      if(remove||dirty||(!block&&!quit)){
        const changes=tableEdit(view.state,block,remove?null:table)
        const end=changes.from+changes.insert.length
        const anchor=end+(block&&!remove&&doc.current.sliceString(changes.to,changes.to+1)==='\n'?1:0)
        view.dispatch({changes,selection:{anchor},annotations:isolateHistory.of('full'),userEvent:'table',scrollIntoView:true})
        if(view.state.doc===doc.current&&(!block||remove||block.raw!==tableText(table)))throw Error('请在正文空行插入表格')
      }
      close()
      return await flush()
    }catch(e){warn(e.message);ask(null);return false}
  }
  useLayoutEffect(()=>{
    const parent=document.getElementById('root')
    parent.inert=true
    focus(r,c)
    return ()=>{parent.inert=false;controller.current=null}
  },[])
  useLayoutEffect(()=>{
    controller.current={save:()=>finish(),quit:()=>finish(false,true)}
    function key(e){
      if(e.isComposing||e.key!=='Escape')return
      e.preventDefault()
      if(confirm)ask(null)
      else cancel()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  function resize(axis,add){
    const next=cells.map(a=>[...a]),alignment=[...align]
    let i=row,j=col
    if(axis==='row'){
      if(add)next.splice(++i,0,Array(align.length).fill(''))
      else {next.splice(i,1);i=Math.min(i,next.length-1)}
    }else{
      if(add)j++
      for(const a of next)if(add)a.splice(j,0,'');else a.splice(j,1)
      if(add)alignment.splice(j,0,'left')
      else {alignment.splice(j,1);j=Math.min(j,alignment.length-1)}
    }
    set({cells:next,align:alignment})
    focus(i,j)
  }
  function move(e,i,j){
    if(e.isComposing||!['Tab','Enter'].includes(e.key))return
    const step=e.shiftKey?-1:1
    if(e.key==='Enter')i+=step
    else{
      j+=step
      if(j<0){i--;j=align.length-1}
      if(j===align.length){i++;j=0}
    }
    if(i<0)return
    e.preventDefault()
    if(i===cells.length)set({...table,cells:[...cells,Array(align.length).fill('')]})
    focus(i,j)
  }
  return createPortal(<div className="overlay table-overlay">
    <section className="grid-dialog" role="dialog" aria-modal="true" aria-label="编辑表格">
      <header><Table2/><b>{block?'编辑表格':'插入表格'}</b><span>{cells.length} 行 × {align.length} 列</span>
        {block&&<button className="danger" aria-label="删除表格" onClick={()=>ask('delete')}><Trash2/>删除表格</button>}
      </header>
      <div className="grid-tools">
        <button onClick={()=>resize('row',true)}><Plus/>加行</button>
        <button disabled={cells.length===1} onClick={()=>resize('row',false)}><Minus/>删行</button><i/>
        <button onClick={()=>resize('col',true)}><Plus/>加列</button>
        <button disabled={align.length===1} onClick={()=>resize('col',false)}><Minus/>删列</button><i/>
        {[[AlignLeft,'left','左对齐'],[AlignCenter,'center','居中对齐'],[AlignRight,'right','右对齐']].map(([Icon,id,name])=>
          <button key={id} title={name} aria-label={name} aria-pressed={align[col]===id} onClick={()=>{
            set({...table,align:align.map((a,j)=>j===col?id:a)});focus(row,col)
          }}><Icon/></button>)}
      </div>
      <div className="grid-scroll"><table ref={host} style={{minWidth:align.length*140}}><tbody>
        {cells.map((data,i)=><tr key={i}>{data.map((value,j)=>
          <td key={j} className={i===row&&j===col?'current':''}>
            <input aria-label={'第'+(i+1)+'行第'+(j+1)+'列'} placeholder={i===0?'表头 '+(j+1):''}
              value={value} style={{textAlign:align[j]}} onFocus={()=>select([i,j])}
              onKeyDown={e=>move(e,i,j)} onChange={e=>{
                const next=[...cells];next[i]=[...next[i]];next[i][j]=e.target.value
                set({...table,cells:next})
              }} onPaste={e=>{
                const text=e.clipboardData.getData('text/plain')
                if(!/[\t\n\r]/.test(text))return
                e.preventDefault()
                set(pasteGrid(table,fromTSV(text),i,j))
              }}/>
          </td>)}</tr>)}
      </tbody></table></div>
      {error&&<p role="alert">{error}</p>}
      <footer><span>首行为表头　 Tab 换格　 Enter 换行</span>
        <button onClick={cancel}>取消</button>
        <button className="grid-save" onClick={()=>finish()}><Check/>{block?'完成':'插入表格'}</button>
      </footer>
      {confirm&&<div className="overlay"><form onSubmit={e=>e.preventDefault()}>
        <h3>{confirm==='delete'?'删除整张表格？':'放弃这次表格修改？'}</h3>
        <div className="confirm"><button type="button" onClick={()=>ask(null)}>继续编辑</button>
          <button type="button" className="cancel" onClick={()=>confirm==='delete'?finish(true):close()}>
            {confirm==='delete'?'确认删除':'放弃修改'}</button></div>
      </form></div>}
    </section>
  </div>,document.body)
}
