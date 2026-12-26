import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {cleanTree,encodeMap,decodeMap,mapBlocks,newMap,mapTopics,mapSession,mapEdit,readableBody} from '../web/mindmap.js'
import {pack,parse,relocate} from '../web/model.js'

function document(doc,anchor=0,head=anchor){
  return EditorState.create({doc,selection:{anchor,head},extensions:[markdown({base:markdownLanguage})]})
}

test('indentation, lists and task markers become plain-text branches',()=>{
  const map=newMap('- 旅行\n  - [ ] 相机\n    1. 电池\n    2. 胶卷\n  - [x] 雨衣')
  assert.equal(map.root.topic,'旅行')
  assert.deepEqual(mapTopics(map.root),['旅行','相机','电池','胶卷','雨衣'])
  assert.equal(map.root.children[0].children.length,2)
  assert.equal(newMap('- 一\n- 二','备忘').root.topic,'备忘')
  assert.equal(newMap().root.topic,'中心主题')
})

test('layout is local to each map, legacy branches retain their order and folded state',()=>{
  const map=newMap('- 主题\n  - 一\n    - 子主题\n  - 二')
  assert.equal(map.layout,'right')
  delete map.layout
  map.root.children[0].direction=1
  map.root.children[0].expanded=false
  map.root.children[1].direction=0
  const old='```yuji-mindmap\n'+JSON.stringify(map)+'\n```'
  const body=old+'\n\n'+encodeMap({...newMap('并排'),layout:'row'})
  const [a,b]=mapBlocks(body)
  assert.equal(a.map.layout,'right')
  assert.equal(b.map.layout,'row')
  assert.deepEqual(mapTopics(a.map.root),['主题','一','子主题','二'])
  const session=mapSession(document(body),a)
  const edit=mapEdit(session,a.map.root,'row')
  const [changed,preserved]=mapBlocks(document(body).update({changes:edit}).state.doc.toString())
  assert.equal(changed.map.layout,'row')
  assert.equal(changed.map.root.children[0].expanded,false)
  assert.equal(preserved.raw,b.raw)
  assert.equal(a.raw,old)
})

test('selected text stays, a second map coexists and only the targeted map changes',()=>{
  const text='- 项目\n  - 开发\n  - 测试'
  const state=document(text,0,text.length)
  const session=mapSession(state,null,'清单')
  const first=state.update({changes:mapEdit(session,session.map.root)}).state.doc.toString()
  assert.ok(first.startsWith(text+'\n\n'))
  const both=first+encodeMap(newMap('读书会'))+'\n'
  const [a,b]=mapBlocks(both)
  assert.ok(a.map&&b.map)
  const edit=mapSession(document(both),b)
  const changed=document(both).update({changes:mapEdit(edit,{...b.map.root,topic:'第二期'})}).state.doc.toString()
  assert.equal(mapBlocks(changed)[0].raw,a.raw)
  assert.equal(mapBlocks(changed)[1].map.root.topic,'第二期')
  assert.equal(mapBlocks(changed)[1].map.id,b.map.id)
  assert.throws(()=>mapSession(document(both,a.from+2)),/已有导图/)
})

test('moving a note rewrites ordinary links only, search contains just the topics',()=>{
  const map=newMap('项目\n  - [需求](docs.md)\n  - 设计')
  map.root.children[0].expanded=false
  map.root.children[0].children=[{topic:'试验',id:'child',direction:0}]
  const raw=encodeMap(map)
  const note=parse({path:'工作/迭代.md',raw:'# 迭代\n\n[需求](docs.md)\n\n'+raw})
  note.body=relocate(note,'迭代.md')
  const after=parse({path:'迭代.md',raw:pack(note)})
  assert.equal(mapBlocks(after.body)[0].raw,raw)
  assert.match(after.body,/^.*%E5%B7%A5%E4%BD%9C\/docs.md/)
  assert.equal(decodeMap(raw).root.children[0].expanded,false)
  assert.match(readableBody(after.body),/试验/)
  assert.doesNotMatch(readableBody(after.body),/yuji-mindmap|expanded|version/)
})

test('invalid and nested examples are never interpreted as executable data',()=>{
  assert.throws(()=>mapSession(document('```js\nhello\n```',6)),/代码块外/)
  const bad='```yuji-mindmap\n{not json}\n```'
  assert.equal(mapBlocks(bad)[0].map,null)
  assert.equal(mapBlocks('````md\n'+encodeMap(newMap())+'\n````').length,0)
  const tree=cleanTree({id:'a',topic:'原文',style:{url:'external'},dangerouslySetInnerHTML:'<b>html</b>',image:{url:'external'}})
  assert.deepEqual(tree,{id:'a',topic:'原文'})
  assert.throws(()=>cleanTree({id:'a',topic:'A',children:[{id:'a',topic:'B'}]}))
  assert.throws(()=>cleanTree({id:'a',topic:'字'.repeat(2001)}))
  assert.throws(()=>cleanTree({id:'a',topic:'a',children:Array.from({length:600},(_,i)=>({id:'n'+i,topic:'b'}))}))
  assert.throws(()=>cleanTree({id:'<a>',topic:'文字'}))
})
