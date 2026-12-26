import AppKit
import UniformTypeIdentifiers

extension App:NSMenuDelegate,NSMenuItemValidation {
    var activePage:App {documents.first{$0.window===NSApp.keyWindow} ?? self}
    var markdownType:UTType {UTType(importedAs:"net.daringfireball.markdown",conformingTo:.plainText)}

    func application(_ application:NSApplication,open urls:[URL]){
        if smoke {
            guard isFileTest,let root=vault?.root.deletingLastPathComponent(),
                  urls.allSatisfy({$0.resolvingSymlinksInPath().pathComponents.starts(with:root.pathComponents)}) else{return}
        }
        if window==nil {waiting+=urls;return}
        for url in urls{openDocument(url)}
    }
    func chooseFiles(){
        guard !smoke else{return}
        let panel=NSOpenPanel()
        panel.allowedContentTypes=[markdownType]
        panel.allowsMultipleSelection=true
        panel.message="选择 Markdown 文件，库外文稿将在独立窗口中打开"
        if panel.runModal() == .OK{for url in panel.urls{openDocument(url)}}
    }
    func remember(_ url:URL){
        if !smoke{NSDocumentController.shared.noteNewRecentDocumentURL(url)}
    }
    func menuNeedsUpdate(_ menu:NSMenu){
        guard menu===recentMenu else{return}
        menu.removeAllItems()
        for url in NSDocumentController.shared.recentDocumentURLs.filter(isMarkdown).prefix(12){
            let i=menu.addItem(withTitle:url.lastPathComponent,action:#selector(recent(_:)),keyEquivalent:"")
            i.representedObject=url;i.toolTip=url.path;i.target=self
        }
        if menu.items.isEmpty{menu.addItem(withTitle:"没有最近打开的文件",action:nil,keyEquivalent:"")}
        else{
            menu.addItem(.separator())
            menu.addItem(withTitle:"清除最近记录",action:#selector(recent(_:)),keyEquivalent:"").target=self
        }
    }
    @objc func recent(_ i:NSMenuItem){
        if let url=i.representedObject as? URL{openDocument(url)}
        else{NSDocumentController.shared.clearRecentDocuments(nil)}
    }
    func validateMenuItem(_ item:NSMenuItem)->Bool{
        guard let cmd=item.representedObject as? String else{return true}
        let standalone=activePage !== self
        switch cmd{
        case "open": item.title=standalone ? "打开其他文件…":"打开笔记库…"
        case "refresh": item.title=standalone ? "重新载入文件":"刷新笔记库"
        case "side","focus":return !standalone
        default:break
        }
        return true
    }
    @objc func command(_ i:NSMenuItem){
        guard let cmd=i.representedObject as? String else{return}
        let page=activePage
        switch cmd{
        case "settings":settings()
        case "library":show()
        case "openFile":chooseFiles()
        case "open" where page !== self:chooseFiles()
        case "new","folder","search":show();send(cmd)
        default:page.send(cmd)
        }
    }
    func send(_ command:String){
        web.callAsyncJavaScript("window.command?.(cmd)",arguments:["cmd":command],in:nil,in:.page,completionHandler:nil)
    }
    func settings(){
        guard !smoke else{return}
        let panel=NSAlert()
        let current=NSWorkspace.shared.urlForApplication(toOpen:markdownType)
        let name=current?.deletingPathExtension().lastPathComponent ?? "未设置"
        panel.messageText="默认 Markdown 编辑器"
        panel.informativeText="当前应用为「"+name+"」。更改后，从访达打开 Markdown 文稿将使用屿记。此设置不会导入文件或切换笔记库。"
        if current?.standardizedFileURL==Bundle.main.bundleURL.standardizedFileURL {
            panel.addButton(withTitle:"完成");panel.runModal();return
        }
        panel.addButton(withTitle:"取消")
        panel.addButton(withTitle:"设为默认 Markdown 编辑器")
        guard panel.runModal() == .alertSecondButtonReturn else{return}
        NSWorkspace.shared.setDefaultApplication(at:Bundle.main.bundleURL,toOpen:markdownType){ error in
            if let error{DispatchQueue.main.async{NSAlert(error:error).runModal()}}
        }
    }
    func setFile(_ url:URL)throws{
        file=try SingleFile(url,cache:cache)
        window?.representedURL=url
        window?.title=url.lastPathComponent
        remember(url)
    }
    func libraryPath(_ url:URL)->String? {
        guard let vault,url.pathComponents.starts(with:vault.root.pathComponents) else{return nil}
        let path=vault.path(url)
        guard (try? vault.note(path)) != nil,!path.hasPrefix(vault.bin),
            !path.split(separator:"/").contains(where:{$0=="assets"||$0=="node_modules"}) else{return nil}
        return path
    }
    func openDocument(_ url:URL){
        do{
            guard url.isFileURL,isMarkdown(url) else{throw Problem("请打开 .md 或 .markdown 文稿")}
            let target=url.standardizedFileURL.resolvingSymlinksInPath()
            guard try target.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true else{throw Problem("请选择普通文件")}
            if let page=documents.first(where:{$0.file?.file==target}){
                page.show();page.send("check");return
            }
            if let vault,target.pathComponents.starts(with:vault.root.pathComponents),vault.path(target).hasPrefix(vault.bin){
                throw Problem("请先在笔记库的废纸篓中恢复文件")
            }
            if let path=libraryPath(target){
                remember(target)
                pendingNote=path;show();deliverNote()
                return
            }
            let page=App()
            try page.setFile(target)
            let previous=documents.first{$0.window.isKeyWindow} ?? documents.last
            documents.append(page)
            page.createWindow()
            if let previous{previous.window.addTabbedWindow(page.window,ordered:.above)}
            page.show()
        }catch{
            if smoke {print("Open failed",error);return}
            if !window.isVisible && documents.isEmpty {show()}
            NSAlert(error:error).runModal()
        }
    }
    func deliverNote(){
        guard loaded,let path=pendingNote else{return}
        pendingNote=nil
        web.callAsyncJavaScript("return await window.openNote(path)",arguments:["path":path],in:nil,in:.page,completionHandler:nil)
    }
    func exportFile(_ request:Object,intoLibrary:Bool)throws->Any {
        guard let raw=request["raw"] as? String,let path=request["path"] as? String else{throw Problem("文件内容为空")}
        let name=(path as NSString).lastPathComponent
        let bytes=Data(raw.utf8)
        let destination:URL
        if intoLibrary{
            guard file != nil,let library=delegate.vault else{throw Problem("请先打开笔记库")}
            let proposed=name.hasPrefix(".") ? "导入-"+name:name
            destination=library.unique(try library.note(proposed))
            try bytes.write(to:destination,options:.withoutOverwriting)
        }else{
            let panel=NSSavePanel()
            panel.nameFieldStringValue=name
            panel.allowedContentTypes=[markdownType]
            panel.directoryURL=file?.root ?? vault?.root
            guard panel.runModal() == .OK,let url=panel.url else{return false}
            destination=url.standardizedFileURL
            guard isMarkdown(destination) else{throw Problem("请使用 .md 或 .markdown 扩展名")}
            guard !delegate.documents.contains(where:{$0.file?.file==destination.resolvingSymlinksInPath()}) else{throw Problem("该文件已经打开，请选择其他文件名")}
            if let vault,try vault.note(path)==destination{throw Problem("请选择其他文件名")}
            try bytes.write(to:destination,options:.atomic)
        }
        delegate.openDocument(destination)
        return destination.lastPathComponent
    }
}
