import Foundation

// One file per window. The parent is only a base for relative media paths.
// No directory walk, note metadata, library database, or shared pending file.
final class SingleFile: FileStore {
    let file:URL
    let pending:URL
    init(_ file:URL,cache:URL) throws {
        guard file.isFileURL,isMarkdown(file) else{throw Problem("请选择 .md 或 .markdown 文件")}
        self.file=file
        self.pending=cache.appendingPathComponent(hash(Data(file.path.utf8))+".draft")
        try mkdir(cache)
        super.init(root:file.deletingLastPathComponent())
    }
    func data()throws->Data {
        let props=try fm.attributesOfItem(atPath:file.path)
        guard props[.type] as? FileAttributeType == .typeRegular else{throw Problem("需要普通 Markdown 文件")}
        return try Data(contentsOf:file)
    }
    func record(_ target:URL,_ bytes:Data)throws->Object {
        guard let raw=String(data:bytes,encoding:.utf8),!raw.contains("\0") else{throw Problem("文件不是 UTF-8 文本")}
        let date=(try? target.resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate) ?? Date()
        return ["path":target.lastPathComponent,"raw":raw,"rev":hash(bytes),"mtime":date.timeIntervalSince1970*1000,"single":true]
    }
    func copy(_ prefix:String,_ bytes:Data)throws->URL {
        let out=unique(root.appendingPathComponent(prefix+file.lastPathComponent))
        try bytes.write(to:out,options:.withoutOverwriting)
        return out
    }
    func perform(_ a:Object)throws->Any {
        let op=a["op"] as? String ?? ""
        if op=="scan" {
            let bytes=try data()
            let note=try record(file,bytes)
            var recovered=""
            if fm.fileExists(atPath:pending.path){
                let draft=try Data(contentsOf:pending)
                if bytes != draft {recovered=try copy("恢复草稿-",draft).lastPathComponent}
                try fm.removeItem(at:pending)
            }
            return ["root":root.path,"notes":[note],"folders":[],"skipped":[],"recovered":recovered] as Object
        }
        if op=="image" || op=="loadImage" {return try asset(a)}
        if op=="revision"{return try hash(data())}
        guard a["path"] as? String == file.lastPathComponent else{throw Problem("文件路径已改变")}
        if op=="discardDraft"{
            if fm.fileExists(atPath:pending.path){try fm.removeItem(at:pending)}
            return true
        }
        guard let raw=a["raw"] as? String,!raw.contains("\0") else{throw Problem("缺少 Markdown 正文")}
        let bytes=Data(raw.utf8)
        if op=="draft"{try bytes.write(to:pending,options:.atomic);return true}
        guard op=="save",let rev=a["rev"] as? String else{throw Problem("独立窗口不支持该操作")}
        let current=try? data()
        let target:URL
        if let current,hash(current)==rev {
            if current != bytes{try bytes.write(to:file,options:.atomic)}
            target=file
        }else{
            target=try copy("冲突副本-",bytes)
        }
        var result=try record(target,bytes)
        if target != file{result["conflict"]=true}
        if (try? Data(contentsOf:pending))==bytes{try? fm.removeItem(at:pending)}
        return result
    }
}
