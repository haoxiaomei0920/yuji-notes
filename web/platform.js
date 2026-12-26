export const windows=!!globalThis.yuji
export const explorer=windows?'资源管理器':'访达'
export const mod=e=>windows?e.ctrlKey&&!e.altKey:e.metaKey
export function shortcut(keys){
  if(!windows||!keys)return keys
  return keys.replace(/⇧⌘/g,'⌘⇧').replace(/⌘\s*\+\s*/g,'⌘').replace(/⌘\s*/g,'Ctrl+').replace(/⇧\s*/g,'Shift+')
}
export function fileTitle(s){
  const name=s.trim().replace(/[/\\:\x00-\x1f]/g,'-').replace(/^\.+/,'').slice(0,70)
  if(!windows)return name
  return name.replace(/[<>"|?*]/g,'-').replace(/[. ]+$/,'').replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i,'_$1')
}
