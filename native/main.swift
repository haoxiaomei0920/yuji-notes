import AppKit
import UniformTypeIdentifiers
@preconcurrency import WebKit

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var window:NSWindow!
    var web:WKWebView!
    let queue=DispatchQueue(label:"studio.yuji.disk")
    var vault:Vault?
    var ready=false
    var file:SingleFile?
    var documents=[App]()
    var waiting=[URL]()
    var pendingNote:String?
    var loaded=false
    var recentMenu=NSMenu()
    var cache:URL { smoke ? delegate.vault!.root.deletingLastPathComponent().appendingPathComponent("Files") : support.appendingPathComponent("Files") }
    var isFileTest:Bool { smoke && ProcessInfo.processInfo.environment["YUJI_TEST_FILES"]=="1" }
    var failure:String?
    let smoke=CommandLine.arguments.contains("--smoke-test")
    let support=fm.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Yuji/Index")
    var normal:URL {fm.urls(for:.documentDirectory,in:.userDomainMask)[0].appendingPathComponent("屿记")}
    func setupVault() throws {
        let root:URL
        if smoke {
            let base=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try mkdir(base)
            root=base.appendingPathComponent("屿记")
        }
        else if let last=UserDefaults.standard.string(forKey:"vault"),fm.fileExists(atPath:last){root=URL(fileURLWithPath:last)}
        else {root=normal}
        if (smoke || root==normal) && !fm.fileExists(atPath:root.path){
            try fm.copyItem(at:Bundle.main.resourceURL!.appendingPathComponent("samples"),to:root)
            let list=try fm.subpathsOfDirectory(atPath:root.path).filter{$0.hasSuffix(".md")}.sorted()
            for (i,file) in list.enumerated(){
                let f=root.appendingPathComponent(file)
                let order=["京都漫游计划","产品设计周会","《设计中的设计》读书笔记","十二月的日常","Markdown 写作指南","下一次露营清单","新版本发布计划","手冲咖啡练习","年度阅读清单"]
                let rank=order.firstIndex(of:f.deletingPathExtension().lastPathComponent) ?? i+10
                try? fm.setAttributes([.modificationDate:Date(timeIntervalSinceNow:-Double(rank)*38000)],ofItemAtPath:f.path)
            }
        }
        vault=try Vault(root,cacheDir:smoke ? root.appendingPathComponent(".index"):support)
    }
    func applicationDidFinishLaunching(_ notification:Notification){
        do{try setupVault()}catch{failure=error.localizedDescription}
        let menu=NSMenu()
        func submenu(_ title:String)->NSMenu{
            let m=NSMenu(title:title)
            menu.addItem(withTitle:title,action:nil,keyEquivalent:"").submenu=m
            return m
        }
        let app=submenu("屿记")
        app.addItem(withTitle:"关于屿记",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        item(app,"设置…",",","settings")
        app.addItem(withTitle:"隐藏屿记",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"退出屿记",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        func item(_ m:NSMenu,_ label:String,_ key:String,_ action:String,_ shift:Bool=false){
            let i=m.addItem(withTitle:label,action:#selector(command(_:)),keyEquivalent:key)
            i.target=self;i.representedObject=action
            if shift {i.keyEquivalentModifierMask=[.command,.shift]}
        }
        let file=submenu("笔记")
        item(file,"打开 Markdown 文件…","o","openFile",true)
        let recent=file.addItem(withTitle:"最近打开的文件",action:nil,keyEquivalent:"")
        recentMenu.delegate=self
        recent.submenu=recentMenu
        item(file,"显示笔记库","1","library")
        file.addItem(.separator())
        item(file,"另存为…","s","saveAs",true)
        item(file,"新建笔记","n","new");item(file,"新建文件夹","n","folder",true)
        item(file,"保存","s","save");item(file,"打开笔记库…","o","open")
        item(file,"刷新笔记库","r","refresh");item(file,"在访达中显示","","show")
        file.addItem(withTitle:"关闭窗口",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        let edit=submenu("编辑")
        for (label,action,key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("拷贝","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")]{
            edit.addItem(withTitle:label,action:Selector(action),keyEquivalent:key)
        }
        item(edit,"切换重点标记","m","mark",true)
        item(edit,"切换高亮块","h","callout",true)
        item(edit,"文内查找…","f","find")
        item(edit,"查找和替换…","e","replace",true)
        item(edit,"搜索笔记","k","search")
        let view=submenu("显示")
        item(view,"切换侧栏","\\","side");item(view,"专注模式","f","focus",true)
        item(view,"Markdown 源码","/","source");item(view,"深色 / 浅色","","theme")
        let windows=submenu("窗口")
        windows.addItem(withTitle:"将标签页移到新窗口",action:#selector(NSWindow.moveTabToNewWindow(_:)),keyEquivalent:"")
        windows.addItem(withTitle:"合并所有窗口",action:#selector(NSWindow.mergeAllWindows(_:)),keyEquivalent:"")
        NSApp.windowsMenu=windows
        NSApp.mainMenu=menu
        createWindow()
        if waiting.isEmpty { show() }
        let urls=waiting;waiting.removeAll()
        for url in urls{openDocument(url)}
    }
    func show(){
        window.deminiaturize(nil)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
    }
    func createWindow(){
        let config=WKWebViewConfiguration()
        if file != nil {
            config.userContentController.addUserScript(WKUserScript(source:"window.singleFile=true",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
        if smoke && (file==nil || isFileTest),let script=try? String(contentsOfFile:"tests/smoke.js",encoding:.utf8){
            config.userContentController.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
            let env=ProcessInfo.processInfo.environment
            let suite=["pins","files","cursor","rich","maps"].first{env["YUJI_TEST_"+$0.uppercased()]=="1"} ?? ""
            if !suite.isEmpty,let tests=try? String(contentsOfFile:"tests/\(suite).js",encoding:.utf8){
                config.userContentController.addUserScript(WKUserScript(source:tests,injectionTime:.atDocumentStart,forMainFrameOnly:true))
            }
            config.websiteDataStore = .nonPersistent()
        }
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"vault")
        web=WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate=self
        web.setValue(false,forKey:"drawsBackground")
        let size=NSScreen.main?.visibleFrame.size ?? NSSize(width:1280,height:820)
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:min(size.width-48,file==nil ? 1340:1000),height:min(size.height-80,855)),styleMask:file==nil ? [.titled,.closable,.resizable,.miniaturizable,.fullSizeContentView]:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
        window.tabbingMode = .disallowed
        window.title="屿记"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent=true
        if let file {
            window.title=file.file.lastPathComponent
            window.titleVisibility = .visible
            window.titlebarAppearsTransparent=false
            window.representedURL=file.file
            window.tabbingMode = .automatic
            window.tabbingIdentifier="YujiDocuments"
        }
        window.isReleasedWhenClosed=false
        window.minSize=NSSize(width:file==nil ? 820:640,height:540)
        window.contentView=web
        window.delegate=self
        window.center()
        if !smoke && file==nil {window.setFrameAutosaveName("YujiMain")}
        let ui=Bundle.main.resourceURL!.appendingPathComponent("ui")
        web.loadFileURL(ui.appendingPathComponent("index.html"),allowingReadAccessTo:ui)
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url?.isFileURL==true && action.navigationType == .other ? .allow:.cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        ready=false;loaded=false
        webView.reload()
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{
        show();return true
    }
    func windowShouldClose(_ sender:NSWindow)->Bool{
        prepareClose{ok in
            guard ok else{return}
            if self.file==nil {sender.orderOut(nil)}
            else {
                self.web.configuration.userContentController.removeScriptMessageHandler(forName:"vault",contentWorld:.page)
                sender.delegate=nil
                sender.close()
                delegate.documents.removeAll{$0===self}
            }
        }
        return false
    }
    func prepareClose(_ done:@escaping(Bool)->Void){
        guard ready else {done(true);return}
        web.callAsyncJavaScript("return await window.closeEditor()",arguments:[:],in:nil,in:.page){ result in
            if case .success(let ok)=result,ok as? Bool==true {done(true);return}
            self.show()
            let alert=NSAlert()
            alert.messageText="「"+self.window.title+"」尚未保存"
            alert.informativeText="关闭可能丢失未保存的修改。"
            alert.addButton(withTitle:"取消")
            alert.addButton(withTitle:"仍然关闭")
            done(alert.runModal() == .alertSecondButtonReturn)
        }
    }
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply {
        var remaining=documents+[self]
        func next(_ ok:Bool){
            guard ok,let page=remaining.popLast() else{sender.reply(toApplicationShouldTerminate:ok);return}
            page.prepareClose(next)
        }
        DispatchQueue.main.async{next(true)}
        return .terminateLater
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler reply:@escaping(Any?,String?)->Void){
        guard message.frameInfo.isMainFrame,let a=message.body as? Object,let op=a["op"] as? String else{reply(nil,"请求无效");return}
        switch op {
        case "ready": ready=true;reply(smoke,nil);return
        case "loaded": loaded=true;deliverNote();reply(true,nil);return
        case "settings":delegate.settings();reply(true,nil);return
        case "openFile":delegate.chooseFiles();reply(true,nil);return
        case "library":delegate.show();reply(true,nil);return
        case "saveAs","importFile":
            do{reply(try exportFile(a,intoLibrary:op=="importFile"),nil)}catch{reply(nil,error.localizedDescription)}
            return
        case "relative":
            if let file,let relative=a["path"] as? String,let dest=try? file.url(relative),isMarkdown(dest){
                delegate.openDocument(dest);reply(true,nil)
            }else{reply(nil,"找不到关联的 Markdown 文件")}
            return
        case "theme":
            let dark=a["dark"] as? Bool == true
            window.appearance=NSAppearance(named:dark ? .darkAqua:.aqua)
            reply(true,nil);return
        case "drag":
            if let e=NSApp.currentEvent,e.type == .leftMouseDown || e.type == .leftMouseDragged {window.performDrag(with:e)}
            reply(true,nil);return
        case "copyOutline":
            guard let text=a["text"] as? String else{reply(nil,"缺少列表内容");return}
            NSPasteboard.general.clearContents()
            reply(NSPasteboard.general.setString(text,forType:.string),nil)
            return
        case "link":
            if let s=a["url"] as? String,let u=URL(string:s),["https","http"].contains(u.scheme){NSWorkspace.shared.open(u)}
            reply(true,nil);return
        case "show":
            if let file {NSWorkspace.shared.activateFileViewerSelecting([file.file])}
            else if let v=vault,let u=try? v.url(a["path"] as? String ?? "",privatePath:true){
                if u==v.root {NSWorkspace.shared.open(u)}else{NSWorkspace.shared.activateFileViewerSelecting([u])}
            }
            reply(true,nil);return
        case "open" where file==nil && !smoke:
            let dialog=NSOpenPanel()
            dialog.canChooseFiles=false;dialog.canChooseDirectories=true;dialog.canCreateDirectories=true
            dialog.prompt="打开笔记库";dialog.message="选择一个存放 Markdown 文件的文件夹"
            guard dialog.runModal() == .OK,let root=dialog.url else{reply(false,nil);return}
            do{
                let new=try Vault(root,cacheDir:support)
                let result=try new.scan()
                vault=new;UserDefaults.standard.set(root.path,forKey:"vault")
                reply(result,nil)
            }catch{reply(nil,error.localizedDescription)}
            return
        case "testFiles" where isFileTest:
            // Fixed fixtures only, confined to the disposable test workspace.
            do{
                let library=delegate.vault!,dir=library.root.deletingLastPathComponent().appendingPathComponent("文稿")
                let first=dir.appendingPathComponent("旅行准备.markdown")
                let other=dir.appendingPathComponent("README.md")
                switch a["action"] as? String {
                case "start":
                    try mkdir(dir)
                    try Data((a["raw"] as! String).utf8).write(to:first,options:.withoutOverwriting)
                    try Data("# 说明文件\n\n独立标签".utf8).write(to:other,options:.withoutOverwriting)
                    // Exercise the same Apple event that Finder delivers to a running editor.
                    let event=NSAppleEventDescriptor(eventClass:AEEventClass(kCoreEventClass),eventID:AEEventID(kAEOpenDocuments),
                        targetDescriptor:.currentProcess(),returnID:AEReturnID(kAutoGenerateReturnID),transactionID:AETransactionID(kAnyTransactionID))
                    let list=NSAppleEventDescriptor.list()
                    list.insert(NSAppleEventDescriptor(fileURL:first),at:1)
                    event.setParam(list,forKeyword:AEKeyword(keyDirectObject))
                    try event.sendEvent(options:.noReply,timeout:3)
                case "tabs":
                    delegate.openDocument(other)
                    delegate.openDocument(first)
                case "external":try Data("其他应用已修改".utf8).write(to:first,options:.atomic)
                case "library":delegate.openDocument(try library.note("旅行准备.markdown"))
                case "close":delegate.documents.last?.window.performClose(nil)
                default:break
                }
                reply(["count":delegate.documents.count,"tabs":delegate.documents.first?.window.tabbedWindows?.count ?? 1,
                       "raw":try String(contentsOf:first,encoding:.utf8)],nil)
            }catch{reply(nil,error.localizedDescription)}
            return
        case "snapshot" where smoke:
            web.takeSnapshot(with:nil){image,err in
                if let data=image?.tiffRepresentation,let png=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]){
                    let snapshots = ["pins":"pins","single":"single","canvas":"map-editor", "map":"map-note", "row":"map-row",
                                     "rowNote":"map-row-note", "rich":"rich", "palette":"palette","grid":"grid", "tip":"callout", "slash":"slash"]
                    let name = snapshots.first(where:{a[$0.key] as? Bool == true})?.value ?? "preview"
                    let path = "build/\(name).png"
                    try? png.write(to:URL(fileURLWithPath:path))
                }
                reply(true,nil)
            }
            return
        case "report" where smoke:
            let ok=(a["ok"] as? Bool)==true
            print("Smoke:",a["details"] ?? "")
            if let root=delegate.vault?.root,root.path.hasPrefix(fm.temporaryDirectory.path),root.lastPathComponent=="屿记",UUID(uuidString:root.deletingLastPathComponent().lastPathComponent) != nil {
                try? fm.removeItem(at:root.deletingLastPathComponent())
            }
            exit(ok ? 0:1)
        default:break
        }
        if let file {
            queue.async{
                do{
                    let result=try file.perform(a)
                    DispatchQueue.main.async{
                        if op=="save",let item=result as? Object,item["conflict"] as? Bool==true,
                           let name=item["path"] as? String {
                            let target=file.root.appendingPathComponent(name)
                            do{try self.setFile(target)}catch{reply(nil,error.localizedDescription);return}
                        }
                        reply(result,nil)
                    }
                }catch{DispatchQueue.main.async{reply(nil,error.localizedDescription)}}
            }
            return
        }
        guard let v=vault else {reply(nil,failure ?? "无法打开笔记库");return}
        queue.async{
            do{
                let result=try v.perform(a)
                DispatchQueue.main.async{reply(result,nil)}
            }catch{DispatchQueue.main.async{reply(nil,error.localizedDescription)}}
        }
    }
}
let delegate=App()
let app=NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate=delegate
app.run()
