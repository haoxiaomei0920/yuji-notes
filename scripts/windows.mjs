import {build} from 'esbuild'
import fs from 'node:fs/promises'
import {createWriteStream} from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {pipeline} from 'node:stream/promises'
import {createHash} from 'node:crypto'
import {NtExecutable,NtExecutableResource} from 'pe-library'
import {Data,Resource} from 'resedit'
import extract from 'extract-zip'
import yazl from 'yazl'

const {version}=JSON.parse(await fs.readFile('package.json','utf8'))
const electron='45.8.2'
const digest='995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
const file='electron-v'+electron+'-win32-x64.zip'
const cache=path.resolve('build/electron/cached')
const base=path.resolve('build/win-x64')
const root=path.join(base,'resources/app')
const uiOnly=process.argv.includes('--ui')
if(!uiOnly){
  await fs.mkdir(cache,{recursive:true})
  const zip=path.join(cache,file)
  if(!await fs.stat(zip).catch(()=>null)){
    const url='https://github.com/electron/electron/releases/download/v'+electron+'/'+file
    execFileSync('curl',['-fSL','--retry','3',url,'-o',zip+'.part'],{stdio:'inherit'})
    await fs.rename(zip+'.part',zip)
  }
  if(createHash('sha256').update(await fs.readFile(zip)).digest('hex')!==digest)throw Error('Electron SHA-256 校验失败')
  await fs.rm(base,{recursive:true,force:true})
  await extract(zip,{dir:base})
  await fs.unlink(path.join(base,'resources/default_app.asar'))
  const source=path.join(base,'electron.exe')
  const exe=NtExecutable.from(await fs.readFile(source),{ignoreCert:true})
  const res=NtExecutableResource.from(exe)
  const icon=Data.IconFile.from(await fs.readFile('windows/Yuji.ico'))
  const group=Resource.IconGroupEntry.fromEntries(res.entries)[0]
  Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,icon.icons.map(i=>i.data))
  const vi=Resource.VersionInfo.fromEntries(res.entries)[0]
  const v=version.split('.').map(Number)
  vi.setProductVersion(...v,0,1033)
  vi.setFileVersion(...v,0,1033)
  vi.setStringValues({lang:1033,codepage:1200},{FileDescription:'屿记',InternalName:'Yuji',ProductName:'屿记',OriginalFilename:'Yuji.exe',CompanyName:'屿记'})
  vi.outputToResourceEntries(res.entries)
  res.outputResource(exe)
  await fs.writeFile(path.join(base,'Yuji.exe'),Buffer.from(exe.generate()))
  await fs.unlink(source)
}
await fs.mkdir(path.join(root,'ui'),{recursive:true})
await fs.writeFile(path.join(root,'package.json'),JSON.stringify({name:'yuji-notes',productName:'屿记',version,main:'main.cjs'}))
for(const file of ['main.cjs','preload.cjs','storage.cjs','Yuji.ico'])await fs.copyFile('windows/'+file,path.join(root,file))
await fs.cp('samples',path.join(root,'samples'),{recursive:true,filter:p=>path.basename(p)!=='.DS_Store'})
await fs.copyFile('web/index.html',path.join(root,'ui/index.html'))
await fs.copyFile('windows/README.txt',path.join(base,'使用说明.txt'))
await fs.copyFile('LICENSE',path.join(base,'Yuji-LICENSE.txt'))
await fs.writeFile(path.join(base,'ThirdPartyNotices.txt'),execFileSync(process.execPath,['scripts/notices.js']))
await build({entryPoints:['web/main.jsx'],bundle:true,minify:true,target:'chrome130',outfile:path.join(root,'ui/app.js')})
if(!uiOnly){
  const name='Yuji-'+version+'-Windows-x64'
  const zip=new yazl.ZipFile()
  const archive=path.resolve('build',name+'.zip')
  const done=pipeline(zip.outputStream,createWriteStream(archive))
  for(const entry of await fs.readdir(base,{recursive:true,withFileTypes:true})){
    if(entry.isFile()){
      const file=path.join(entry.parentPath,entry.name)
      zip.addFile(file,'Yuji/'+path.relative(base,file).split(path.sep).join('/'))
    }
  }
  zip.end()
  await done
  console.log(archive)
}
