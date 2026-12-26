import {parse,pack} from '../../web/model.js'
import MindElixir from 'mind-elixir'
import 'mind-elixir/style.css'
const finish=x=>webkit.messageHandlers.finish.postMessage(x)
const log=x=>webkit.messageHandlers.log.postMessage(x)
async function probe(){
  const options={el:'#map',toolBar:false,contextMenu:false,editable:true}
  const m=new MindElixir(options)
  const data=MindElixir.new('屿记')
  data.nodeData.children=[{id:'a',topic:'规划'},{id:'b',topic:'验证'}]
  const err=await m.init(data)
  if(err)throw err
  log('initial: '+document.body.innerText.slice(0,100))
  await m.addChild(m.findEle('a'),{id:'child',topic:'写作'})
  await m.reshapeNode(m.findEle('child'),{topic:'高亮块'})
  await m.moveNodesIn([m.findEle('child')],m.findEle('b'))
  m.undo()
  const undo=m.getData().nodeData.children[0].children?.[0]?.id==='child'
  m.redo()
  const fence='```'
  const note=parse({path:'开发计划.md',raw:'# 开发计划\n\n首段\n\n尾段'})
  note.body=note.body.replace('\n\n','\n\n'+fence+'yuji-mindmap\n'+JSON.stringify(m.getData())+'\n'+fence+'\n\n')
  const restored=parse({path:'开发计划.md',raw:pack(note)})
  const saved=restored.body.split('\n')[3]
  log({undo,restored:restored.body===note.body})

  m.destroy()
  const next=new MindElixir(options)
  const err2=await next.init(JSON.parse(saved))
  if(err2) throw err2
  const t=next.findEle('child')
  const verified=undo&&restored.body===note.body&&t.offsetWidth>0&&t.innerText.includes('高亮块')&&next.getData().nodeData.children[1].children[0].id==='child'
  log({width:t.offsetWidth,height:t.offsetHeight,svg:typeof next.exportSvg,png:typeof next.exportPng})
  next.destroy()
  for(const [branches,leaves] of [[10,9],[12,24]]){
    const tree=MindElixir.new('阅读计划')
    tree.nodeData.children=Array.from({length:branches},(_,i)=>({
      id:'group'+i,topic:'主题 '+i,
      children:Array.from({length:leaves},(_,j)=>({id:'leaf'+i+'-'+j,topic:'待读书目 '+i+'-'+j}))
    }))
    const start=performance.now()
    const instance=new MindElixir(options)
    const initError=await instance.init(tree)
    if(initError)throw initError
    const width=instance.findEle('leaf'+(branches-1)+'-'+(leaves-1)).offsetWidth
    if(!width)throw Error('last leaf was not laid out')
    log({nodes:1+branches*(leaves+1),ms:Math.round(performance.now()-start),lastLeafWidth:width})
    instance.destroy()
  }
  finish({verified})
}
probe().catch(e=>finish('Failed '+e+' '+e.stack))
