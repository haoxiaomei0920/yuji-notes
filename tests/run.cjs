const {spawnSync}=require('node:child_process')
const r=spawnSync('build/屿记.app/Contents/MacOS/Yuji',['--smoke-test'],{timeout:38000,stdio:'inherit'})
if(r.error)console.error(r.error)
process.exit(r.status??1)
