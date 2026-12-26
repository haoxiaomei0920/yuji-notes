import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {slashQuery,slashMatches} from '../web/slash.js'

function query(doc,anchor=doc.length,readOnly=false){
  return slashQuery(EditorState.create({
    doc, selection:{anchor},
    extensions:[markdown({base:markdownLanguage}),EditorState.readOnly.of(readOnly)]
  }))
}

test('slash at the start of a line or after whitespace supports Chinese and full width input',()=>{
  assert.deepEqual(query('/'),{from:0,to:1,query:''})
  assert.equal(query('上一段\n／标题').query,'标题')
  assert.equal(query('下一步 /db').from,4)
  assert.equal(query('/原来的文字',1).from,0)
  assert.equal(query(' /h2',4,true),null)
})

test('do not trigger on code, URLs or ordinary slashes',()=>{
  for(const text of ['https://','目录/文件','2026/12/16','/Users/name','a/b','```js\n/','    /h1']){
    assert.equal(query(text),null,text)
  }
  assert.equal(query('`test /`',7),null)
  assert.equal(query('[x](https://test) ',12),null)
})

test('each action is reachable by shortcut and multiple aliases',()=>{
  const items=slashMatches('')
  assert.equal(items.length,24)
  for(const {id,shortcut,label} of items) {
    assert.equal(slashMatches(shortcut)[0]?.id,id)
    assert.equal(slashMatches(label)[0]?.id,id)
  }
  for(const [alias,id] of Object.entries({bg:'table',ys:'color',重点:'mark',swdt:'mindmap',导图:'mindmap',glk:'callout',高亮:'callout',callout:'callout',DAIBAN:'task',待办:'task',db:'task',标题2:'h2',yyl:'',yy:'quote',dmk:'code',fgx:'rule',Ｈ３:'h3',wxlb:'bullet',yxlb:'number'})){
    assert.equal(slashMatches(alias)[0]?.id??'',id,alias)
  }
})
