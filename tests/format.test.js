import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {history} from '@codemirror/commands'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {format,formatting,toolbarState,linkFields,setLink} from '../web/format.js'

function make(doc,anchor=0,head=doc.length){
  const view={
    state:EditorState.create({doc,selection:{anchor,head},
      extensions:[history(),formatting,markdown({base:markdownLanguage})]}),
    dispatch(tr){view.state=tr.state||view.state.update(tr).state},
    text(){return this.state.doc.toString()},
    click(key){format(this,key);return this.text()}
  }
  return view
}

test('multi-line list conversion retains checked tasks, indentation and blank lines',()=>{
  const v=make('甲\n- [x] 乙\n\n  - 丙')
  assert.equal(v.click('task'),'- [ ] 甲\n- [x] 乙\n\n  - [ ] 丙')
  assert.equal(v.click('number'),'1. 甲\n2. 乙\n\n  3. 丙')
  assert.equal(v.click('bullet'),'- 甲\n- 乙\n\n  - 丙')
  assert.equal(v.click('bullet'),'甲\n乙\n\n  丙')
  assert.equal(v.click('quote'),'> 甲\n> 乙\n\n  > 丙')
  assert.equal(v.click('plain'),'甲\n乙\n\n  丙')
})

test('selection up to the start of the next line excludes that line',()=>{
  const v=make('苹果\n梨\n葡萄',5,0)
  assert.equal(v.click('h2'),'## 苹果\n## 梨\n葡萄')
  assert.equal(v.click('h3'),'### 苹果\n### 梨\n葡萄')
})

test('inline styles preserve paragraph prefixes and are reversible',()=>{
  for(const [key,s] of Object.entries({bold:'**',italic:'*',strike:'~~',inline:'`'})){
    const before='## 南方\n- [ ] 春天\n\n- 公园'
    const v=make(before)
    assert.equal(v.click(key),'## '+s+'南方'+s+'\n- [ ] '+s+'春天'+s+'\n\n- '+s+'公园'+s)
    assert.equal(v.click(key),before)
  }
})

test('switch off an armed style without leaving Markdown markers',()=>{
  const v=make('开头',2,2)
  assert.equal(v.click('bold'),'开头')
  assert.equal(toolbarState(v.state).bold,true)
  assert.equal(v.click('bold'),'开头')
  assert.ok(!toolbarState(v.state).bold)
})

test('edit a web link or just retain its label',()=>{
  const v=make('看[链接](https://example.org)',3,3)
  const fields=linkFields(v.state)
  assert.equal(fields.label,'链接')
  assert.equal(fields.url,'https://example.org')
  setLink(v,{...fields,url:''})
  assert.equal(v.text(),'看链接')
})

test('block insertion uses a safe fence and preserves selection content',()=>{
  const v=make('代码\n```\n示例')
  assert.equal(v.click('code'),'````\n代码\n```\n示例\n````\n')
  assert.equal(v.click('undo'),'代码\n```\n示例')
  assert.equal(v.click('rule'),'代码\n```\n示例\n\n---\n\n')
})


test('a callout wraps selected lines and preserves formatting, blank lines and selection direction',()=>{
  const before='**重点**\n\n- 待办\n引用'
  const v=make(before,before.length,0)
  assert.equal(v.click('callout'),'> [!TIP]\n> **重点**\n> \n> - 待办\n> 引用')
  assert.ok(v.state.selection.main.anchor>v.state.selection.main.head)
  assert.equal(toolbarState(v.state).callout,true)
  assert.equal(v.click('callout'),before)
  assert.match(v.click('undo'),/^> \[!TIP\]/)
  assert.equal(v.click('redo'),before)
})

test('callout handles cursor on an empty line and does not include a following paragraph',()=>{
  const v=make('前文\n\n后文',3,3)
  assert.equal(v.click('callout'),'前文\n> [!TIP]\n> \n后文')
  assert.equal(v.state.selection.main.head,v.text().indexOf('\n后文'))
  assert.equal(v.click('callout'),'前文\n\n后文')
  const partial=make('第一段\n第二段\n第三段',1,8)
  assert.equal(partial.click('callout'),'> [!TIP]\n> 第一段\n> 第二段\n第三段')
  assert.equal(partial.click('callout'),'第一段\n第二段\n第三段')
})

test('unwrap from inside, and do not alter a fenced code example',()=>{
  const v=make('> [!TIP]\n> 一\n> 二\n\n> 普通引用',15,15)
  assert.equal(v.click('callout'),'一\n二\n\n> 普通引用')
  const doc='```md\n> [!TIP]\n> 代码\n```'
  assert.equal(make(doc,17,17).click('callout'),doc)
})
