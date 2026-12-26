import {syntaxTree} from '@codemirror/language'

const commands=[
  ['h1','一级标题','h1 heading1 yjbt yijibiaoti 标题1 bt1 1'],
  ['h2','二级标题','h2 heading2 ejbt erjibiaoti 标题2 bt2 2'],
  ['h3','三级标题','h3 heading3 sjbt sanjibiaoti 标题3 bt3 3'],
  ['task','待办清单','todo task check checkbox db dbqd daiban qingdan renwu 任务 复选框'],
  ['callout','高亮块','glk callout tip highlight gaoliang gaoliangkuai gl 提示'],
  ['color','字体颜色','ys color ztys yanse zitiyanse 文字颜色'],
  ['mark','重点标记','zd mark zdbj zhongdian biaoji 重点 荧光笔 标记'],
  ['table','表格','bg table biaoge 表格'],
  ['mindmap','思维导图','swdt mindmap mind map dt daotu siwei siweidaotu 脑图 naotu'],
  ['bullet','无序列表','ul bullet list wxlb wuxu wuxuliebiao liebiao 项目符号'],
  ['number','有序列表','ol number ordered list yxlb youxu youxuliebiao liebiao 编号'],
  ['quote','引用','quote yy yinyong blockquote'],
  ['code','代码块','code dmk daima daimakuai codeblock'],
  ['rule','分隔线','hr divider line fgx fengexian 分割线 水平线'],
  ['image','图片','img image tp tupian pic 照片'],
  ['link','链接','link url lj lianjie 超链接 网址'],
  ['bold','加粗','bold b jc jiacu 粗体'],
  ['italic','斜体','italic i xt xieti'],
  ['strike','删除线','del strike scx shanchuxian'],
  ['inline','行内代码','inline hndm hangneidaima'],
  ['plain','正文','text plain zw zhengwen 段落'],
  ['h4','四级标题','h4 heading4 sijibiaoti 标题4 bt4 4'],
  ['h5','五级标题','h5 heading5 wujibiaoti 标题5 bt5 5'],
  ['h6','六级标题','h6 heading6 liujibiaoti 标题6 bt6 6']
].map(([id,label,words])=>{
  const aliases=words.split(' ')
  if(/^h\d$/.test(id))aliases.push('标题','bt','biaoti','heading')
  return {id,label,shortcut:aliases[0],aliases:[label,...aliases]}
})

export function slashMatches(query){
  const q=query.normalize('NFKC').toLowerCase()
  if(!q)return commands
  const rank=word=>word===q?0:word.startsWith(q)?1:word.includes(q)?2:3
  return commands.map(item=>({item,score:Math.min(...item.aliases.map(rank))}))
    .filter(x=>x.score<3).sort((a,b)=>a.score-b.score).map(x=>x.item)
}

// Only inspect the tail of the current line. Pasted paths and code are literal.
export function slashQuery(state){
  const {head,empty}=state.selection.main
  if(!empty||state.readOnly)return null
  const line=state.doc.lineAt(head)
  const text=state.sliceDoc(Math.max(line.from,head-40),head)
  const m=/(?:^|\s)([/／])([\p{L}\p{M}\p{N}]{0,32})$/u.exec(text)
  if(!m)return null
  const from=head-m[2].length-1
  for(let n=syntaxTree(state).resolveInner(from,1);n;n=n.parent){
    if(['FencedCode','CodeBlock','InlineCode','URL','Link','Image','HTMLBlock'].includes(n.name))return null
  }
  return {from,to:head,query:m[2]}
}
