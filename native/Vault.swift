import Foundation
import CryptoKit
import SQLite3

typealias Object = [String:Any]
let fm = FileManager.default
struct Problem: LocalizedError {
    let message:String
    init(_ m:String){message=m}
    var errorDescription:String?{message}
}
func hash(_ data: Data) -> String { SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined() }
func mkdir(_ u:URL) throws { try fm.createDirectory(at:u,withIntermediateDirectories:true) }

// Markdown stays authoritative for content. Pins are a local, per-vault preference.
final class Index {
    var db:OpaquePointer?
    init(_ file:URL) {
        guard sqlite3_open(file.path,&db)==SQLITE_OK else {return}
        run("CREATE TABLE IF NOT EXISTS notes(path TEXT PRIMARY KEY, stamp TEXT, rev TEXT, body TEXT)")
        run("CREATE TABLE IF NOT EXISTS pins(path TEXT PRIMARY KEY)")
    }
    deinit { sqlite3_close(db) }
    @discardableResult func run(_ sql:String,_ args:[String]=[])->[String] {
        var q:OpaquePointer?
        guard sqlite3_prepare_v2(db,sql,-1,&q,nil)==SQLITE_OK else {return []}
        defer {sqlite3_finalize(q)}
        for (i,s) in args.enumerated(){sqlite3_bind_text(q,Int32(i+1),s,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))}
        guard sqlite3_step(q)==SQLITE_ROW else{return []}
        return (0..<sqlite3_column_count(q)).map{String(cString:sqlite3_column_text(q,$0))}
    }
}

func isMarkdown(_ url:URL)->Bool { ["md","markdown"].contains(url.pathExtension.lowercased()) }

class FileStore {
    let root:URL
    init(root:URL){self.root=root}

    // Restrict every file operation to the selected directory. Never follow symlinks.
    func url(_ path:String, privatePath:Bool=false) throws -> URL {
        var u=root
        if path.isEmpty{return u}
        for v in path.components(separatedBy:"/") {
            guard !v.isEmpty,v != ".",v != "..",(!v.hasPrefix(".") || (privatePath && v==".yuji")),!v.contains("\0") else{throw Problem("路径无效")}
            u.appendPathComponent(v)
            if (try? fm.destinationOfSymbolicLink(atPath:u.path)) != nil {throw Problem("不能操作符号链接")}
        }
        return u
    }
    func path(_ u:URL)->String {u.pathComponents.dropFirst(root.pathComponents.count).joined(separator:"/")}
    func unique(_ u:URL)->URL {
        var p=u
        var i=2
        while fm.fileExists(atPath:p.path){
            p=u.deletingLastPathComponent().appendingPathComponent(u.deletingPathExtension().lastPathComponent+" \(i)."+u.pathExtension)
            i+=1
        }
        return p
    }
    func asset(_ a:Object)throws->String {
        func str(_ key:String)->String {a[key] as? String ?? ""}
        let p=str("path")
        switch str("op"){
        case "image":
            let ext=str("ext").lowercased()
            guard ["png","jpg","jpeg","gif","webp"].contains(ext),let data=Data(base64Encoded:str("data")) else{throw Problem("图片格式不支持")}
            let file=try url("assets/"+UUID().uuidString+"."+ext)
            try mkdir(file.deletingLastPathComponent())
            try data.write(to:file,options:.withoutOverwriting)
            return path(file)
        case "loadImage":
            let file=try url(p)
            let ext=file.pathExtension.lowercased()
            guard ["png","jpg","jpeg","gif","webp"].contains(ext) else {throw Problem("图片格式不支持")}
            return "data:image/"+(ext=="jpg" ? "jpeg":ext)+";base64,"+(try Data(contentsOf:file)).base64EncodedString()
        default:throw Problem("图片操作无效")
        }
    }
}

final class Vault: FileStore {
    let index:Index
    let pending:URL
    let bin=".yuji/trash/"
    init(_ dir:URL, cacheDir:URL) throws {
        let root=dir.standardizedFileURL.resolvingSymlinksInPath()
        try mkdir(root)
        try? mkdir(cacheDir)
        let key=hash(Data(root.path.utf8))
        index=Index(cacheDir.appendingPathComponent(key+".sqlite"))
        pending=cacheDir.appendingPathComponent(key+".pending")
        super.init(root:root)
    }
    func note(_ path:String)throws -> URL {
        guard isMarkdown(URL(fileURLWithPath:path)) else {throw Problem("仅支持 Markdown 文件")}
        return try url(path,privatePath:path.hasPrefix(".yuji/trash/"))
    }
    func read(_ u:URL, cached:Bool=false)throws->Object {
        let props=try fm.attributesOfItem(atPath:u.path)
        let m=(props[.modificationDate] as? Date ?? Date()).timeIntervalSince1970
        let stamp="\(m)-\(props[.size] ?? 0)-\(props[.systemFileNumber] ?? 0)"
        let key=path(u)
        var row=cached ? index.run("SELECT rev,body FROM notes WHERE path=? AND stamp=?",[key,stamp]) : []
        if row.count != 2 {
            let data=try Data(contentsOf:u)
            guard let s=String(data:data,encoding:.utf8),!s.contains("\0") else{throw Problem("不是 UTF-8 文本")}
            row=[hash(data),s]
            index.run("INSERT OR REPLACE INTO notes VALUES(?,?,?,?)",[key,stamp]+row)
        }
        let pinned = !index.run("SELECT 1 FROM pins WHERE path=?",[key]).isEmpty
        return ["path":key,"mtime":m*1000,"rev":row[0],"raw":row[1],"pinned":pinned]
    }
    // The last uncommitted edit is separate from the cache. Recovery never
    // overwrites the original, even if another editor changed it meanwhile.
    func recover() throws -> String {
        guard fm.fileExists(atPath:pending.path) else {return ""}
        let draft=try JSONDecoder().decode([String:String].self,from:Data(contentsOf:pending))
        guard let p=draft["path"],let raw=draft["raw"] else{throw Problem("无法读取恢复草稿")}
        let u=try note(p), data=Data(raw.utf8)
        var recovered=""
        if (try? Data(contentsOf:u)) != data {
            let parent=u.deletingLastPathComponent()
            let dir=fm.fileExists(atPath:parent.path) ? parent:root
            let copy=unique(dir.appendingPathComponent("恢复草稿-"+u.lastPathComponent))
            try data.write(to:copy,options:.withoutOverwriting)
            recovered=path(copy)
        }
        try fm.removeItem(at:pending)
        return recovered
    }
    func scan()throws -> Object {
        let recovered=try recover()
        var files=[Object](),dirs=[String](),skipped=[String]()
        index.run("BEGIN")
        defer {index.run("COMMIT")}
        index.run("CREATE TEMP TABLE IF NOT EXISTS seen(path TEXT PRIMARY KEY)")
        index.run("DELETE FROM seen")
        func walk(_ u:URL,_ trash:Bool)throws {
            let keys:[URLResourceKey]=[.isDirectoryKey,.isSymbolicLinkKey,.isRegularFileKey,.isPackageKey]
            for file in try fm.contentsOfDirectory(atPath:u.path) where !file.hasPrefix("."){
                let f=u.appendingPathComponent(file)
                do {
                    let v=try f.resourceValues(forKeys:Set(keys))
                    if v.isSymbolicLink==true || v.isPackage==true {continue}
                    if v.isDirectory==true {
                        if !trash && ["assets","node_modules"].contains(f.lastPathComponent){continue}
                        if !trash{dirs.append(path(f))}
                        try walk(f,trash)
                    }else if v.isRegularFile==true && isMarkdown(f) {
                        files.append(try read(f,cached:true))
                        index.run("INSERT OR IGNORE INTO seen VALUES(?)",[path(f)])
                    }
                } catch { skipped.append(path(f)) }
            }
        }
        try walk(root,false)
        let trash=try url(".yuji/trash",privatePath:true)
        if fm.fileExists(atPath:trash.path){try walk(trash,true)}
        index.run("DELETE FROM notes WHERE path NOT IN (SELECT path FROM seen)")
        if skipped.isEmpty {index.run("DELETE FROM pins WHERE path NOT IN (SELECT path FROM seen)")}
        return ["recovered":recovered,"notes":files,"folders":dirs,"root":root.path,"skipped":skipped]
    }
    func check(_ u:URL,_ rev:String)throws {
        guard try hash(Data(contentsOf:u))==rev else {throw Problem("文件已在其他地方修改，请刷新笔记库。")}
    }
    func perform(_ a:Object)throws -> Any {
        func str(_ key:String)->String {a[key] as? String ?? ""}
        let p=str("path"), rev=str("rev"),body=Data(str("raw").utf8)
        switch str("op"){
        case "scan": return try scan()
        case "readNote": return try read(note(p))
        case "pin":
            let u=try note(p)
            guard let pinned=a["pinned"] as? Bool,!p.hasPrefix(bin),
                  try u.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true else{throw Problem("无法置顶该笔记")}
            let sql=pinned ? "INSERT OR REPLACE INTO pins(path) VALUES(?) RETURNING path":"DELETE FROM pins WHERE path=? RETURNING path"
            guard index.run(sql,[p]) == [p] else{throw Problem("未能保存置顶状态，请刷新笔记库后重试")}
            return pinned
        case "create":
            let u=unique(try note(p))
            try body.write(to:u,options:.withoutOverwriting)
            return try read(u)
        case "discardDraft":
            if fm.fileExists(atPath:pending.path) {
                let draft=try JSONDecoder().decode([String:String].self,from:Data(contentsOf:pending))
                guard draft["path"]==p else {throw Problem("笔记路径与草稿不匹配")}
                try fm.removeItem(at:pending)
            }
            return true
        case "draft":
            _=try note(p)
            let draft=try JSONEncoder().encode(["path":p,"raw":str("raw")])
            try draft.write(to:pending,options:.atomic)
            return true
        case "save":
            let u=try note(p)
            guard !p.hasPrefix(bin) else {throw Problem("请先恢复笔记")}
            if (try? check(u,rev)) == nil {
                let parent=u.deletingLastPathComponent()
                let dir=fm.fileExists(atPath:parent.path) ? parent:root
                let copy=unique(dir.appendingPathComponent("冲突副本-"+u.lastPathComponent))
                try body.write(to:copy,options:.withoutOverwriting)
                try? fm.removeItem(at:pending)
                var result=try read(copy)
                result["conflict"]=true
                return result
            }
            try body.write(to:u,options:.atomic)
            try? fm.removeItem(at:pending)
            return try read(u)
        case "folder":
            let u=try url(p)
            guard !fm.fileExists(atPath:u.path),!["assets","node_modules"].contains(u.lastPathComponent) else{throw Problem("名称已存在或被保留")}
            try mkdir(u)
            return true
        case "removeFolder":
            let u=try url(p)
            guard u != root,try fm.contentsOfDirectory(atPath:u.path).isEmpty else{throw Problem("只能移除空文件夹")}
            try fm.trashItem(at:u,resultingItemURL:nil)
            return true
        case "move","trash","restore","purge":
            let u=try note(p)
            try check(u,rev)
            var dst:URL
            if str("op")=="purge" {
                guard p.hasPrefix(bin) else{throw Problem("仅可移除废纸篓内的笔记")}
                try fm.trashItem(at:u,resultingItemURL:nil)
                index.run("DELETE FROM notes WHERE path=?",[p])
                index.run("DELETE FROM pins WHERE path=?",[p])
                return true
            } else if str("op")=="trash" {
                dst=try note(bin+UUID().uuidString+"/"+p)
            } else if str("op")=="restore" {
                guard p.hasPrefix(bin) else{throw Problem("笔记未被删除")}
                dst=unique(try note(p.split(separator:"/").dropFirst(3).joined(separator:"/")))
            } else {
                dst=try note(str("dest"))
                if u==dst{return try read(u)}
                if fm.fileExists(atPath:dst.path){throw Problem("目标位置已有同名笔记")}
            }
            try mkdir(dst.deletingLastPathComponent())
            try fm.moveItem(at:u,to:dst)
            index.run("UPDATE OR REPLACE pins SET path=? WHERE path=?",[path(dst),p])
            index.run("DELETE FROM notes WHERE path=?",[p])
            return try read(dst)
        case "image","loadImage":return try asset(a)
        default: throw Problem("未知操作")
        }
    }
}
