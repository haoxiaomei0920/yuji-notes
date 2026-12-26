const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('yuji',{
  single: process.argv.includes('--yuji-document'),
  listen(callback){
    ipcRenderer.on('yuji-action',(_,action,data)=>callback(action,data))
  },
  async request(message){
    const result=await ipcRenderer.invoke('vault',message)
    if(result.error)throw new Error(result.error)
    return result.value
  }
})
