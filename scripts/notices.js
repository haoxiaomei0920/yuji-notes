import {readFileSync, readdirSync} from 'node:fs'
const lock=JSON.parse(readFileSync('package-lock.json'))
console.log('京都漫游计划 · 图片来自 PJH / Unsplash\nhttps://unsplash.com/photos/ErFt-wgrOFg\nhttps://unsplash.com/license\n')
for(const [path,meta] of Object.entries(lock.packages)){
  if(!path||meta.dev)continue
  const file=readdirSync(path).find(name=>/^licen[cs]e(\.|$)/i.test(name))
  if(!file)throw new Error('Missing license for '+path)
  const license=readFileSync(path+'/'+file,'utf8').replace(/[ \t]+$/gm,'').trim()
  console.log('\n'+path.slice(13)+' '+meta.version+'\n\n'+license)
}
