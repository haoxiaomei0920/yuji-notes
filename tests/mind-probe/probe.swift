import AppKit
@preconcurrency import WebKit
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
class Receiver:NSObject,WKScriptMessageHandler{
  func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
    print(message.body)
    if message.name=="finish" {
      let result=message.body as? [String:Any]
      exit(result?["verified"] as? Bool == true ? 0 : 1)
    }
  }
}
let receiver=Receiver(),config=WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
for k in ["finish","log"]{config.userContentController.add(receiver,name:k)}
config.userContentController.addUserScript(WKUserScript(source:"window.onerror=(m,url,l)=>webkit.messageHandlers.finish.postMessage(m+' '+l)",injectionTime:.atDocumentStart,forMainFrameOnly:true))
let frame=NSRect(x:0,y:0,width:950,height:660)
let web=WKWebView(frame:frame,configuration:config)
let window=NSWindow(contentRect:frame,styleMask:[.titled],backing:.buffered,defer:false)
window.contentView=web
window.orderBack(nil)
let dir=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
web.loadFileURL(dir.appendingPathComponent("index.html"),allowingReadAccessTo:dir)
DispatchQueue.main.asyncAfter(deadline:.now()+12){exit(1)}
app.run()
