import test from 'node:test'
import assert from 'node:assert/strict'
import {parse,pack,relative,resolve,relocate,preview,compareNotes} from '../web/model.js'

test('pins take priority, then use the chosen sort within each group',()=>{
  const notes=['D','B','A','C'].map((title,mtime)=>({title,mtime,pinned:mtime<2,star:mtime===2}))
  const order=sort=>[...notes].sort((a,b)=>compareNotes(a,b,sort)).map(x=>x.title).join('')
  assert.equal(order(0),'BDCA')
  assert.equal(order(1),'DBAC')
  assert.equal(order(2),'BDAC')
  notes.forEach(n=>{n.trash=true})
  assert.equal(order(0),'CABD')
})

test('Markdown with and without front matter round trips',()=>{
  for(const raw of ['# 标题','# 标题\n\n\n\n第三行','---\ntags: [a, b]\n---\n# 测试\n\n内容','---\r\nother: 42\r\n---\r\n没有标题\r\n','普通正文\n\n# 其他','']){
    const n=parse({raw,path:'旅行/京都.md'})
    assert.equal(pack(n),raw)
  }
})
test('update tags while keeping unrelated YAML fields',()=>{
  const n=parse({raw:'---\nname: 123\ntags:\n  - 工作\n  - 旅行\nother: ok\n---\n# 标题\n\n正文',path:'test.md'})
  assert.deepEqual(n.tags,['工作','旅行'])
  const out=pack({...n,tags:['阅读','a,b'],tagsChanged:true,star:true,starChanged:true})
  assert.match(out,/name: 123\ntags: \["阅读","a,b"\]\nother: ok/)
  assert.equal(parse({path:'test.md',raw:out}).star,true)
})
test('relative image references resolve after note moves or goes to trash',()=>{
  const path='旅行/日本/京都.md',target='assets/照片 (秋).png'
  const link=relative(path,target)
  assert.equal(resolve(path,link),target)
  assert.equal(resolve('.yuji/trash/uuid/'+path,link),target)
  assert.equal(resolve(path,'../../../private.jpg'),null)
  assert.equal(relocate({path,body:'![照片]('+link+')'},'1.md'),'![照片]('+relative('1.md',target)+')')
})
test('find text inside long notes',()=>{
  assert.match(preview('前言'.repeat(2000)+'要搜索的内容','搜索'),/要搜索的内容/)
})

test('standalone files retain full Markdown source and never synthesize a heading',()=>{
  for(const raw of ['','无标题','---\nx: 1\n---\n# 原文\n','\uFEFF# 计划\r\n\r\n第一行\r\n']){
    const n=parse({path:'项目.markdown',raw,single:true})
    assert.equal(n.title,'项目.markdown')
    assert.equal(pack(n),raw)
    assert.equal(pack({...n,body:n.body+'尾注'}),raw+'尾注')
  }
  assert.equal(parse({path:'项目.markdown',raw:'正文'}).title,'项目')
})
