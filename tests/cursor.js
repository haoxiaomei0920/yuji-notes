window.smokeTest=async()=>{
  const $=q=>document.querySelector(q)
  const delay=(ms=60)=>new Promise(r=>setTimeout(r,ms))
  await delay(780)
  window.command('new');await delay(300)
  const body=$('.cm-content'),scroll=$('.scroll')
  const lines=()=>Array.from(body.querySelectorAll('.cm-line'))
  function current(){
    const {focusNode,focusOffset}=getSelection()
    const el=focusNode?.nodeType===1?focusNode:focusNode?.parentElement
    if(el===body)return lines().indexOf(body.children[focusOffset])
    return lines().indexOf(el?.closest('.cm-line'))
  }
  async function set(text){
    body.focus()
    document.execCommand('selectAll');await delay()
    document.execCommand('insertText',false,text)
    await delay(230)
    scroll.scrollTop=0;await delay()
  }
  async function click(i,fraction=.5,offset=30,detail=1){
    const line=lines()[i],bounds=scroll.getBoundingClientRect()
    let box=line.getBoundingClientRect()
    if(box.bottom>bounds.bottom||box.top<bounds.top){
      line.scrollIntoView({block:'center'})
      await delay()
      box=line.getBoundingClientRect()
    }
    const x=Math.round(box.left+offset),y=Math.round(box.top+box.height*fraction)
    const target=document.elementFromPoint(x,y)
    if(!line.contains(target))throw Error('unexpected click target '+i+' '+target?.className+' y='+y)
    for(const type of ['mousedown','mouseup']){
      target.dispatchEvent(new MouseEvent(type,{clientX:x,clientY:y,detail,button:0,buttons:type==='mousedown'?1:0,bubbles:true,cancelable:true,view:window}))
    }
    await delay()
    return current()
  }
  async function arrow(d,shiftKey=false){
    const key=d>0?'ArrowDown':'ArrowUp'
    body.dispatchEvent(new KeyboardEvent('keydown',{key,code:key,keyCode:d>0?40:38,shiftKey,bubbles:true,cancelable:true}))
    await delay()
    return current()
  }
  const failures=[]
  async function probe(name){
    const n=lines().length
    for(let i=0;i<n;i++){
      const got=await click(i)
      if(got!==i)failures.push(name+' click '+i+' got '+got)
    }
    for(const d of [1,-1]){
      await click(d>0?0:n-1)
      for(let k=1;k<n;k++){
        const prev=current(),got=await arrow(d)
        if(got!==prev+d)failures.push(name+' '+(d>0?'down ':'up ')+prev+' got '+got)
      }
    }
  }
  await set('第一行\n第二行\n\n第四行\n第五行\n\n第七行\n第八行')
  await probe('plain')
  await set('开头\n## 第一节\n普通文字\n\n## 第二节\n- 列表甲\n- 列表乙\n\n### 第三节\n> 引用\n\n普通文字\n<mark>重点</mark>\n<span style="color:#2563c4">蓝色</span>\n末行')
  await probe('mixed')
  await click(1)
  await arrow(1,true)
  if(getSelection().isCollapsed||current()!==2)failures.push('shift selection')
  await set('开头\n\n# 一级标题\n\n> [!TIP]\n> 提醒一\n> 提醒二\n\n- [ ] 任务一\n- [x] 已完成\n\n---\n\n下一行\n\n```js\nconst a = 1\n```\n\n结束')
  await probe('blocks')
  const map='```yuji-mindmap\n'+JSON.stringify({version:1,id:'map',root:{id:'root',topic:'中心'}})+'\n```'
  await set('## 第一节\n表格上方\n\n| 表头 | 内容 |\n| --- | --- |\n| 甲 | 乙 |\n\n表格下方\n## 第二节\n导图上方\n\n'+map+'\n\n导图下方\n最后一行')
  if(!$('.grid-preview')||!$('.map-svg'))failures.push('embedded blocks')
  await probe('embeds')
  await set(Array.from({length:16},(_,i)=>'## 小节 '+i+'\n甲乙丙丁\n\n测试段落').join('\n'))
  for(const i of [1,9,24,38,55,62,63,54,29,5,0]){
    const got=await click(i)
    if(got!==i)failures.push('scroll '+i+' got '+got)
  }
  await click(59,.5,18,3)
  if(getSelection().toString().trim()!=='测试段落')failures.push('triple click '+getSelection().toString())
  await click(57)
  for(const [type,i] of [['mousedown',57],['mousemove',59],['mouseup',59]]){
    const box=lines()[i].getBoundingClientRect()
    const x=Math.round(box.left+(i===57?1:100)),y=Math.round(box.top+box.height/2)
    document.elementFromPoint(x,y).dispatchEvent(new MouseEvent(type,{clientX:x,clientY:y,detail:1,
      button:0,buttons:type==='mouseup'?0:1,bubbles:true,cancelable:true,view:window}))
    await delay()
  }
  if(!getSelection().toString().includes('甲乙丙丁')||!getSelection().toString().includes('测试段落'))failures.push('drag selection '+getSelection().toString())
  const long='这是一段用来测试自动折行的长文字。'.repeat(12)
  await set('## 标题\n'+long+'\n末行')
  const wrapped=lines()[1]
  const rowHeight=parseFloat(getComputedStyle(wrapped).lineHeight)
  const count=Math.round(wrapped.getBoundingClientRect().height/rowHeight)
  if(count<2)throw Error('not wrapped')
  await click(1,0.5/count)
  const start=getSelection().focusOffset
  await arrow(1)
  if(current()!==1||getSelection().focusOffset<=start)failures.push('wrapped down')
  await arrow(-1)
  if(current()!==1||getSelection().focusOffset!==start)failures.push('wrapped up')
  await click(2)
  document.execCommand('insertText',false,'定位成功')
  await delay()
  if(!lines()[2].textContent.includes('定位成功'))failures.push('insert after click')
  await report(!failures.length,failures.join(', ')||'Line clicks, vertical movement, shift selection, triple-click, mouse drag, scroll, headings, tasks, callouts, tables, mind maps and wrapping')
}
