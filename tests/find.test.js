import test from 'node:test'
import assert from 'node:assert/strict'
import {findText} from '../web/find.js'

test('find literal text, punctuation, UTF-16 offsets and case',()=>{
  assert.deepEqual(findText('📝A+B.a+b','a+b'),[{from:2,to:5},{from:6,to:9}])
  assert.equal(findText('aA','A',true).length,1)
  assert.equal(findText('abc','').length,0)
  assert.equal(findText('aa','aa').length,1)
})
test('rich find excludes link destinations, HTML tags, embedded tables and mind maps',()=>{
  const s='[echo](https://example.com/echo) <mark>echo</mark>\n\n| echo |\n| --- |\n| echo |\n\n```yuji-mindmap\n{"topic":"echo"}\n```'
  assert.equal(findText(s,'echo').length,2)
  assert.equal(findText(s,'mark').length,0)
  assert.equal(findText(s,'echo',false,true).length,5)
  assert.equal(findText(s,'topic',false,true).length,0)
})
