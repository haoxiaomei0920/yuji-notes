import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history} from '@codemirror/commands'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {format,formatting,paintEditing,toolbarState} from '../web/format.js'
import {inks,paintRuns,pair,plainPaint} from '../web/paint.js'
import {tableBlocks,grid,tableEdit,tableText,pasteGrid,fromTSV} from '../web/tableModel.js'
import {newMap,encodeMap,decodeMap} from '../web/mindmap.js'

function editor(doc){
  const view={
    state:EditorState.create({doc,selection:{anchor:0,head:doc.length},
      extensions:[history(),formatting,paintEditing,markdown({base:markdownLanguage})]}),
    dispatch(tr){view.state=tr.state||view.state.update(tr).state},
    get text(){return this.state.doc.toString()},
    select(anchor,head=anchor){this.dispatch({selection:{anchor,head}})},
    click(id){format(this,id);return this.text},
    input(from,to,insert){this.dispatch({changes:{from,to,insert},selection:{anchor:from+insert.length},userEvent:insert?'input.type':'delete.backward'})}
  }
  return view
}

test('all palette entries can be combined with focus marking, recolored and reset',()=>{
  const e=editor('重点文字')
  for(const [id] of inks){
    e.click(id)
    assert.equal(toolbarState(e.state).ink,id)
    assert.equal(e.text,pair(id).join('重点文字'))
    e.click('mark')
    assert.equal(e.text,pair(id).join('<mark>重点文字</mark>'))
    assert.equal(e.click('mark'),pair(id).join('重点文字'))
  }
  assert.equal(e.click('default'),'重点文字')
})
test('partial recoloring splits a run without losing text or paragraph structure',()=>{
  const e=editor('## 春夏秋冬')
  e.click('red')
  const at=e.text.indexOf('夏')
  e.select(at,at+2)
  e.click('blue');e.click('mark')
  assert.equal(plainPaint(e.text),'## 春夏秋冬')
  assert.deepEqual(paintRuns(e.text).runs.map(r=>[r.text,r.ink,!!r.mark]),[
    ['## ',undefined,false],['春','red',false],['夏秋','blue',true],['冬','red',false]])
  e.click('undo');e.click('undo')
  assert.equal(e.text,'## '+pair('red').join('春夏秋冬'))
})
test('format before typing, split at Enter and handle deletion without orphan tags',()=>{
  const e=editor('')
  e.click('mark');e.click('blue')
  assert.equal(e.text,'')
  e.input(0,0,'上下')
  const mid=e.text.indexOf('下')
  e.select(mid);e.input(mid,mid,'\n')
  const [a,b]=e.text.split('\n')
  assert.equal(a,'<mark>'+pair('blue').join('上')+'</mark>')
  assert.equal(b,'<mark>'+pair('blue').join('下')+'</mark>')
  const at=e.text.indexOf('下')+1
  e.select(at);e.input(at,at,'\n')
  assert.equal(e.text,a+'\n'+b+'\n')
  const marked=editor('<mark>甲乙</mark>')
  marked.select(marked.text.length)
  marked.input(marked.text.length-1,marked.text.length,'')
  assert.equal(marked.text,'<mark>甲</mark>')
  marked.select(7);marked.input(6,7,'')
  assert.equal(marked.text,'')
})
test('unrecognized HTML, incomplete markers and code stay literal',()=>{
  for(const text of ['<mark>未完成','<span style="color:red">文字</span>','<img src="x">']){
    assert.equal(paintRuns(text).markers.length,0)
  }
  const e=editor('```\n普通文字\n```')
  assert.equal(e.click('mark'),'```\n普通文字\n```')
})
test('empty tables, pasted TSV, special characters and alignments round trip',()=>{
  for(const table of [grid(),grid(1,1),grid(3,1),fromTSV('标题\t内容\r\n周末\t甲|乙\r\n甲\\\t乙\r\n')]){
    assert.deepEqual(tableBlocks(tableText(table))[0].table,table)
  }
  const base=grid(2,2)
  base.cells[0][0]='保留'
  base.align[1]='center'
  const next=pasteGrid(base,fromTSV('一\t二\n三\t四'),1,1)
  assert.equal(next.cells[0][0],'保留')
  assert.equal(next.cells[2][2],'四')
  assert.equal(next.align[1],'center')
  assert.deepEqual(tableBlocks(tableText(next))[0].table,next)
})
test('table editing targets only one block and refuses fenced code',()=>{
  const text='之前\n\n'+tableText(grid())+'\n\n之后'
  const e=editor(text)
  const [block]=tableBlocks(text)
  const changes=tableEdit(e.state,block,fromTSV('甲\t乙'))
  e.dispatch({changes})
  assert.equal(e.text,'之前\n\n| 甲 | 乙 |\n| --- | --- |\n\n之后')
  const code=editor('```md\n'+text+'\n```')
  assert.equal(tableBlocks(code.text).length,0)
  code.select(8)
  assert.throws(()=>tableEdit(code.state,null,grid()),/代码块/)
})
test('mind map saves safe appearance values only',()=>{
  const map=newMap()
  Object.assign(map.root,{ink:'red',important:true,style:{color:'url(x)'}})
  const saved=decodeMap(encodeMap(map)).root
  assert.equal(saved.ink,'red')
  assert.equal(saved.important,true)
  assert.ok(!saved.style)
  map.root.ink='red;position:fixed'
  assert.ok(!decodeMap(encodeMap(map)).root.ink)
})

test('exiting a mark stops before the next styled phrase, tables follow intact text',()=>{
  const e=editor('<mark>甲</mark><mark>乙</mark>')
  e.select(7);e.click('mark')
  const at=e.state.selection.main.head
  e.input(at,at,'。')
  assert.equal(e.text,'<mark>甲</mark>。<mark>乙</mark>')
  e.select(7)
  e.dispatch({changes:tableEdit(e.state,null,grid())})
  assert.ok(e.text.startsWith('<mark>甲</mark>。<mark>乙</mark>\n\n|'))
})
