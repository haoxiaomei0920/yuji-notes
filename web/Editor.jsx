import {mod} from './platform'
import {findMarks} from './FindBar'
import {previews} from './MapPreview'
import {SlashMenu,slashExtension} from './SlashMenu'
import React,{useLayoutEffect,useRef,useState} from 'react'
import {EditorView,Decoration,WidgetType,ViewPlugin,keymap,placeholder} from '@codemirror/view'
import {EditorState,Compartment} from '@codemirror/state'
import {syntaxTree} from '@codemirror/language'
import {history,historyKeymap,defaultKeymap,indentWithTab} from '@codemirror/commands'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {call,relative,resolve} from './model'
import {calloutAt} from './callout'
import {paintRuns,inkById} from './paint'
import {format,formatting,paintEditing,protectedText} from './format'

class TipTitle extends WidgetType{
  // The label is a visual replacement for the editable Markdown header.
  ignoreEvent(){return false}
  toDOM(){
    const label=document.createElement('span')
    label.className='tip-label'
    label.textContent='💡 提示'
    return label
  }
}

class Photo extends WidgetType {
  constructor(path,label){super();this.path=path;this.label=label}
  eq(other){return this.path===other.path && this.label===other.label}
  toDOM(view){
    const box=document.createElement('span')
    box.className='photo'
    const img=document.createElement('img')
    img.alt=this.label
    img.onload=()=>view.requestMeasure()
    img.onerror=()=>{box.textContent='图片加载失败 · '+this.label}
    box.appendChild(img)
    call('loadImage',{path:this.path}).then(src=>{img.src=src}).catch(()=>img.onerror())
    return box
  }
  ignoreEvent(){return false}
}
class Check extends WidgetType{
  constructor(done){super();this.done=done}
  eq(other){return this.done===other.done}
  toDOM(view){
    const e=document.createElement('input')
    e.type='checkbox';e.checked=this.done;e.disabled=view.state.readOnly
    e.onmousedown=ev=>ev.preventDefault()
    e.onchange=()=>{
      const at=view.posAtDOM(e)
      const line=view.state.doc.lineAt(at)
      const pos=line.from+line.text.search(/\[[ xX]\]/)
      if(pos>=line.from)view.dispatch({changes:{from:pos+1,to:pos+2,insert:e.checked?'x':' '}})
    }
    return e
  }
}
function live(path){
  function build(view){
    const state=view.state,doc=state.doc,r=[],atoms=[]
    const active=view.hasFocus?doc.lineAt(state.selection.main.head).number:-1
    const lineStyle=(at,cls)=>r.push(Decoration.line({class:cls}).range(at))
    const mark=(a,b,cls)=>{if(b>a)r.push(Decoration.mark({class:cls}).range(a,b))}
    const hide=(a,b,widget)=>{if(b>a)r.push(Decoration.replace({widget}).range(a,b))}
    const {from,to}=view.viewport
    for(let i=doc.lineAt(from).number;i<=doc.lineAt(to).number;i++){
      const l=doc.line(i)
      if(!l.length)lineStyle(l.from,'gap')
      if(!l.text.includes('<')||protectedText(state,l.from))continue
      const {runs,markers}=paintRuns(l.text,p=>protectedText(state,l.from+p))
      for(const [a,b] of markers){
        hide(l.from+a,l.from+b)
        atoms.push(Decoration.mark({}).range(l.from+a,l.from+b))
      }
      for(const run of runs){
        if(!run.ink&&!run.mark)continue
        const ink=inkById[run.ink]
        r.push(Decoration.mark({class:(run.mark?'important ':'')+(ink?'ink-text':''),
          attributes:ink?{style:'--ink-day:'+ink[2]+';--ink-night:'+ink[3]}:{}}).range(l.from+run.from,l.from+run.to))
      }
    }
    let tip=calloutAt(state,doc.lineAt(from).number)
    syntaxTree(state).iterate({from,to,enter(node){
      const {from:a,to:b,name:k}=node,l=doc.lineAt(a),editing=l.number===active
      const s=()=>doc.sliceString(a,b)
      if(k.startsWith('ATXHeading'))lineStyle(l.from,'heading h'+k.slice(-1))
      if(k==='StrongEmphasis')mark(a,b,'bold')
      if(k==='Emphasis')mark(a,b,'italic')
      if(k==='Strikethrough')mark(a,b,'strike')
      if(k==='InlineCode')mark(a,b,'inline-code')
      if(k==='FencedCode'){
        if(l.text==='```yuji-mindmap')return false
        for(let i=Math.max(l.number,doc.lineAt(from).number);i<=Math.min(doc.lineAt(b).number,doc.lineAt(to).number);i++)lineStyle(doc.line(i).from,'code-line')
        return false
      }
      if(k==='QuoteMark'&&a===l.from){
        if(l.text.startsWith('> [!')||l.text.startsWith('>['))tip=calloutAt(state,l.number)
        if(tip&&l.number<=tip.last){
          const first=l.number===tip.first
          lineStyle(l.from,'callout'+(first?' tip-top':'')+(l.number===tip.last?' tip-bottom':''))
          if(first){
            if(!editing)hide(l.from,l.to,new TipTitle())
            else mark(l.from,l.to,'symbol')
          }else if(editing)mark(a,b,'symbol')
          else hide(a,b+(doc.sliceString(b,b+1)===' '?1:0))
          return false
        }
        lineStyle(l.from,'quote')
      }
      if(k==='HorizontalRule'&&!editing){lineStyle(l.from,'rule');hide(a,b);return false}
      if(k==='ListMark'){
        const task=/^\s+\[[xX ]\] /.test(l.text.slice(b-l.from))
        if(!editing && /^[-+*]$/.test(s())){
          hide(a,b)
          if(!task)lineStyle(l.from,'bullet')
        }
        if(!task)lineStyle(l.from,'item')
      }
      if(k==='TaskMarker'){
        const done=/x/i.test(s())
        if(done)lineStyle(l.from,'completed')
        if(!editing)hide(a,b,new Check(done))
      }
      if(['EmphasisMark','HeaderMark','StrikethroughMark','QuoteMark','CodeMark'].includes(k)){
        if(editing)mark(a,b,'symbol')
        else hide(a,b+(['HeaderMark','QuoteMark'].includes(k)&&doc.sliceString(b,b+1)===' '?1:0))
      }
      if(k==='Image'||k==='Link'){
        if(l.to<b || editing)return false
        const m=s().match(/^!?\[([^\]]*)\]\((\S+?)(?:\s+".*")?\)$/)
        if(!m)return false
        const file=resolve(path,m[2])
        if(k==='Image'&&file)hide(a,b,new Photo(file,m[1]))
        if(k==='Link'&&m[1]){
          hide(a,a+1);hide(a+1+m[1].length,b)
          r.push(Decoration.mark({class:'link',attributes:{'data-link':m[2]}}).range(a+1,a+1+m[1].length))
        }
        return false
      }
    }})
    return {decorations:Decoration.set(r,true),atoms:Decoration.set(atoms)}
  }
  return ViewPlugin.fromClass(class{
    constructor(v){Object.assign(this,build(v))}
    update(u){
      if(u.docChanged||u.viewportChanged||u.focusChanged||u.selectionSet||syntaxTree(u.startState)!==syntaxTree(u.state))Object.assign(this,build(u.view))
    }
  },{decorations:v=>v.decorations,provide:plugin=>EditorView.atomicRanges.of(v=>v.plugin(plugin)?.atoms||Decoration.none)})
}
export function Editor({actions,note,change,editor,source,notify,onLink,watch}){
  const el=useRef(),comp=useRef(new Compartment()),latest=useRef()
  const [slash,setSlash]=useState(null)
  latest.current={note,change,onLink,actions,source}
  useLayoutEffect(()=>{
    let alive=true
    async function insert(file,pos){
      try{
        const ext=file.type.split('/')[1]
        const data=await new Promise((res,rej)=>{
          const r=new FileReader()
          r.onerror=()=>rej(r.error)
          r.onload=()=>res(r.result.split(',')[1])
          r.readAsDataURL(file)
        })
        if(!alive)return
        const asset=await call('image',{data,ext})
        if(!alive)return
        const url=relative(latest.current.note.path,asset)
        const label=file.name.replace(/[\[\]\n]/g,'')
        const image='!['+label+']('+url+')\n'
        const at=pos==null?view.state.selection.main.head:Math.min(pos,view.state.doc.length)
        const text=(view.state.doc.lineAt(at).from!==at?'\n':'')+image
        view.dispatch({changes:{from:at,insert:text},selection:{anchor:at+text.length},scrollIntoView:true})
      }catch(e){notify(e.message)}
    }
    function files(e,v){
      const list=Array.from((e.clipboardData||e.dataTransfer).files).filter(f=>f.type.startsWith('image/'))
      if(!list.length||note.trash)return false
      e.preventDefault()
      let at=e.type==='drop'?v.posAtCoords({x:e.clientX,y:e.clientY}):null
      ;(async()=>{for(const f of list){await insert(f,at);at=null}})()
      return true
    }
    const view=new EditorView({parent:el.current,doc:note.body,extensions:[
      EditorState.readOnly.of(note.trash),EditorView.editable.of(!note.trash),
      EditorView.contentAttributes.of({'aria-label':'笔记正文',spellcheck:'false'}),
      history(),findMarks,formatting,slashExtension(latest,setSlash),markdown({base:markdownLanguage,completeHTMLTags:false}),
      placeholder('开始写作，输入 / 唤起快捷操作…'),
      EditorView.lineWrapping,comp.current.of([]),
      EditorView.domEventHandlers({paste:files,drop:files,mousedown(e){
        const url=e.target.dataset?.link
        if(url&&mod(e)){e.preventDefault();latest.current.onLink(url);return true}
      }}),
      keymap.of([{key:'Mod-Shift-m',run:v=>format(v,'mark')},{key:'Mod-Shift-h',run:v=>format(v,'callout')},{key:'Mod-b',run:v=>format(v,'bold')},{key:'Mod-i',run:v=>format(v,'italic')},indentWithTab,...historyKeymap,...defaultKeymap]),
      EditorView.updateListener.of(u=>{
        if(u.docChanged)latest.current.change({body:u.state.doc.toString()})
        if(u.transactions.length||u.selectionSet)watch.current?.(u.state)
      })
    ]})
    view.addImage=async file=>{await insert(file);if(alive)view.focus()}
    view.jump=line=>{
      const pos=view.state.doc.line(line).from
      view.dispatch({selection:{anchor:pos},effects:EditorView.scrollIntoView(pos,{y:'center'})})
      view.focus()
    }
    editor.current=view
    watch.current?.(view.state)
    return ()=>{alive=false;editor.current=null;view.destroy()}
  },[])
  useLayoutEffect(()=>{
    editor.current.dispatch({effects:comp.current.reconfigure(source?[]:[live(note.path),previews(latest),paintEditing])})
  },[source,note.path])
  return <><div ref={el} className={source?'source':''}/>{slash&&<SlashMenu session={slash}/>}</>
}
