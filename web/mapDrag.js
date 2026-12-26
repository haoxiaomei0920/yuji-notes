// Mind Elixir handles drops directly on a branch or within 12px of its edge.
// Extend the gaps between siblings, and let users move branches back to the root.
function gapTarget(mind,x,y,row){
  const hit=document.elementFromPoint(x,y)
  if(!mind.container.contains(hit))return
  const topic=hit.closest('.me-tpc')
  if(topic)return topic.closest('.me-root')?{target:topic,position:'in'}:null
  let nearest,limit=56*mind.scaleVal
  const sources=mind.dragged.map(t=>t.closest('.me-wrapper')||t)
  for(const target of mind.nodes.querySelectorAll('.me-parent>.me-tpc')){
    const box=target.getBoundingClientRect()
    const aligned=row?y>=box.top&&y<=box.bottom:x>=box.left&&x<=box.right
    if(!aligned)continue
    const before=row?box.left-x:box.top-y
    const after=row?x-box.right:y-box.bottom
    const distance=Math.max(before,after)
    if(distance<0||distance>limit||sources.some(s=>s.contains(target)))continue
    nearest={target,position:before>0?'before':'after'}
    limit=distance
  }
  return nearest
}

export function extendMapDrag(mind){
  const board=mind.container
  const ghost=board.querySelector('.mind-elixir-ghost')
  let drop
  function clear(){
    if(drop)delete drop.target.dataset.drop
    drop=null
  }
  function move(e){
    if(!mind.dragged?.length||ghost?.style.display!=='block'||board.querySelector('.insert-preview')){
      clear()
      return
    }
    const next=gapTarget(mind,e.clientX,e.clientY,mind.nodes.classList.contains('down'))
    if(drop&&drop.target===next?.target&&drop.position===next.position)return
    clear()
    if(!next)return
    drop={...next,sources:[...mind.dragged],pointer:e.pointerId}
    drop.target.dataset.drop=drop.position
  }
  function release(e){
    if(!drop||drop.pointer!==e.pointerId)return
    const {sources,target,position}=drop
    clear()
    const method={before:'moveNodesBefore',after:'moveNodesAfter',in:'moveNodesIn'}[position]
    if(board.contains(target)&&sources.every(s=>board.contains(s)))mind[method](sources,target)
  }
  const events={pointermove:move,pointerup:release,pointercancel:clear,blur:clear}
  for(const [event,fn] of Object.entries(events))board.addEventListener(event,fn)
  return ()=>{
    clear()
    for(const [event,fn] of Object.entries(events))board.removeEventListener(event,fn)
  }
}
