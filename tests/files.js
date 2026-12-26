window.smokeTest=async()=>{
  const $=s=>document.querySelector(s)
  const delay=ms=>new Promise(r=>setTimeout(r,ms))
  const assert=(v,k)=>{if(!v)throw Error(k+' | '+document.body.innerText.slice(0,200))}
  const raw='# 旅行准备\r\n\r\n## 出发前一周\r\n\r\n- [x] 确认住宿和车票\r\n- [ ] 整理相机与充电器\r\n\r\n## 行程安排\r\n\r\n| 日期 | 地点 | 安排 |\r\n| --- | --- | --- |\r\n| 周六 | 京都 | 沿河散步 |\r\n| 周日 | 奈良 | 参观博物馆 |\r\n\r\n'
  const test=(action)=>bridge('testFiles',{action,raw})
  async function wait(predicate,label){
    for(let i=0;i<75;i++){if(await predicate())return;await delay(100)}
    assert(false,label)
  }
  await delay(450)
  if(!window.singleFile){
    const before=await bridge('scan')
    await bridge('create',{path:'旅行准备.markdown',raw:'# 原有文件\n\n同名不覆盖'})
    await test('start')
    await wait(()=>$('.row.chosen')?.innerText.includes('旅行准备'),'import revealed')
    const after=await bridge('scan')
    assert(before.root===after.root&&after.notes.length===before.notes.length+2,'no directory scan')
    assert(after.notes.some(n=>n.path==='旅行准备 2.markdown'&&n.raw===raw+'已核对'),'import copy')
    await test('library')
    await wait(()=>$('.row.chosen')?.innerText.includes('原有文件'),'open existing in library')
    await wait(async()=>(await test('status')).raw==='其他应用已修改','external update')
    await wait(async()=>(await test('status')).count===0,'closing standalone tabs')
    assert($('.row.chosen').innerText.includes('原有文件'),'library selection intact')
    await report(true,'External Markdown windows, tab grouping, file identity, original-path save, CRLF, conflict copy, import, library routing and close')
    return
  }
  const file=$('.file-head .crumb').innerText
  assert(!$('.library')&&!$('.side')&&!$('textarea')&&$('.format-bar'),'isolated editor')
  if(file.includes('README.md')){
    assert($('.cm-content').innerText.includes('独立标签'),'second tab')
    return
  }
  assert($('.grid-preview')&&$('.cm-line.h1'),'file rendered')
  assert((await test('status')).raw===raw,'no changes on open')
  await bridge('snapshot',{single:true})
  const body=$('.cm-content')
  function append(text){
    body.focus()
    document.execCommand('selectAll')
    getSelection().collapseToEnd()
    document.execCommand('insertText',false,text)
  }
  append('已核对')
  await delay(240)
  await window.flush()
  assert((await test('status')).raw===raw+'已核对','save to original')
  const tabs=await test('tabs')
  assert(tabs.count===2&&tabs.tabs===2,'tab grouping and reuse '+JSON.stringify(tabs))
  await delay(900)
  $('.add-file').click()
  await delay(1200)
  await test('external')
  window.command('check')
  await wait(()=>$('.disk-change'),'revision warning')
  append('本地修改')
  await delay(220)
  await window.flush()
  await wait(()=>$('.file-head .crumb').innerText.includes('冲突副本'),'conflict routing')
  assert((await test('status')).raw==='其他应用已修改','conflict preserves disk')
  assert((await bridge('scan')).notes[0].raw.endsWith('本地修改'),'copy content')
  await test('close');await delay(400);await test('close')
}
