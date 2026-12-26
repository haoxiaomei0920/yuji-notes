import {mapBlocks} from './mindmap.js'
import {tableBlocks} from './tableModel.js'
import {markdownLanguage} from '@codemirror/lang-markdown'

// Work in CodeMirror offsets. Never treat the user's query or replacement as a pattern.
export function findText(body,query,exact=false,source=false){
  if(!query)return []
  const skip=mapBlocks(body)
  if(!source){
    skip.push(...tableBlocks(body))
    markdownLanguage.parser.parse(body).iterate({enter(node){
      if(['HTMLTag','URL','Image','LinkMark','HeaderMark','EmphasisMark','StrikethroughMark','CodeMark','QuoteMark','ListMark','TaskMarker','HorizontalRule'].includes(node.name)){
        skip.push({from:node.from,to:node.to})
        return false
      }
    }})
    for(const m of body.matchAll(/^> ?\[!TIP\][ \t]*$/gmi))skip.push({from:m.index,to:m.index+m[0].length})
  }
  skip.sort((a,b)=>a.from-b.from)
  const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),exact?'gu':'giu')
  const hits=[]
  let i=0
  for(const match of body.matchAll(pattern)){
    const from=match.index,to=from+match[0].length
    while(i<skip.length&&skip[i].to<=from)i++
    if(i===skip.length||skip[i].from>=to)hits.push({from,to})
  }
  return hits
}
