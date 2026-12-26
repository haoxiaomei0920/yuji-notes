import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,symlink,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import storage from '../windows/storage.cjs'
const {Store,invalid}=storage

async function fixture(t){
  const dir=await mkdtemp(path.join(tmpdir(),'yuji-win-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const root=path.join(dir,'库'),cache=path.join(dir,'Index')
  await mkdir(root)
  const store=await Store.open(root,cache)
  return {dir,cache,root,store,run:(op,args={})=>store.perform({...args,op})}
}

test('Windows notes, ordered draft and save, pins, duplicate, move, trash and restore',async t=>{
  const {run,root,cache}=await fixture(t)
  const note=await run('create',{path:'示例.markdown',raw:'# 计划'})
  await run('pin',{...note,pinned:true})
  const copy=await run('create',note)
  assert.equal(copy.path,'示例 2.markdown')
  assert.equal(copy.pinned,false)
  const payload={...note,raw:'新正文'}
  const [,saved]=await Promise.all([run('draft',payload),run('save',payload)])
  assert.equal(saved.pinned,true)
  await run('folder',{path:'目录'})
  const moved=await run('move',{...saved,dest:'目录/项目.md'})
  const trash=await run('trash',moved)
  assert.match(trash.path,/^\.yuji\/trash\//)
  await assert.rejects(run('save',trash))
  assert.equal((await run('restore',trash)).path,moved.path)
  const store=await Store.open(root,cache)
  const scan=await store.perform({op:'scan'})
  assert.equal(scan.notes.find(n=>n.pinned).path,moved.path)
  assert.equal(scan.recovered,'')
  await store.perform({op:'pin',path:moved.path,pinned:false})
  assert.equal((await store.perform({op:'readNote',path:moved.path})).pinned,false)
})
test('Windows file conflict protects the original and continues on a new document',async t=>{
  const {cache,dir}=await fixture(t)
  const file=path.join(dir,'例子.MD'),raw='\uFEFF# 计划\r\n'
  await writeFile(file,raw)
  const store=await Store.open(file,cache,true)
  const [note]=(await store.perform({op:'scan'})).notes
  assert.equal(note.raw,raw)
  await writeFile(file,'其他编辑器的内容')
  assert.notEqual(await store.perform({op:'revision'}),note.rev)
  const copy=await store.perform({op:'save',...note,raw:'我的改动'})
  assert(copy.conflict)
  assert.equal(path.basename(store.file),copy.path)
  await store.perform({op:'save',...copy,raw:'继续写'})
  assert.equal(await readFile(store.file,'utf8'),'继续写')
  assert.equal(await readFile(file,'utf8'),'其他编辑器的内容')
  await assert.rejects(store.perform({op:'pin',path:note.path,pinned:true}))
})
test('Windows image paths, reading only UTF-8, reserved names and containment',async t=>{
  const {run,dir,root}=await fixture(t)
  for(const name of ['NUL.txt','a:b','c\\d','prn','COM1.md','a.','x?'])assert(invalid(name),name)
  for(const name of ['../unsafe.md','D:/test.md','folder/./x.md','a\\b.md','.hidden/n.md','LPT1.md']){
    await assert.rejects(run('create',{path:name,raw:'x'}))
  }
  await symlink(dir,path.join(root,'link'),'junction')
  await assert.rejects(run('create',{path:'link/out.md',raw:'x'}))
  const image=await run('image',{data:'aGVsbG8=',ext:'png'})
  assert.equal(await run('loadImage',{path:image}),'data:image/png;base64,aGVsbG8=')
  await writeFile(path.join(root,'bad.md'),Buffer.from([0xff,0x00]))
  assert.deepEqual((await run('scan')).skipped,['bad.md'])
})
test('Windows unsaved draft is recovered once, without replacing the original',async t=>{
  const {run,root,cache}=await fixture(t)
  const note=await run('create',{path:'项目.md',raw:'原文件'})
  await run('draft',{...note,raw:'草稿'})
  const store=await Store.open(root,cache)
  const scan=await store.perform({op:'scan'})
  assert.equal(scan.notes.find(n=>n.path===scan.recovered).raw,'草稿')
  assert.equal(scan.notes.find(n=>n.path===note.path).raw,'原文件')
  assert.equal((await store.perform({op:'scan'})).recovered,'')
})
