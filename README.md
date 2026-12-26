<p align="center"><img src="docs/images/icon.png" width="92" alt="屿记图标"></p>
<h1 align="center">屿记 · Yuji Notes</h1>
<p align="center">用一个文件夹管理笔记，也能随手打开一个 Markdown 文件。</p>
<p align="center"><a href="https://haoxiaomei0920.github.io/yuji-notes/">官网</a> · <b>简体中文</b> · <a href="README.en.md">English</a> · <a href="https://github.com/haoxiaomei0920/yuji-notes/releases/tag/v0.8.0-beta">下载应用</a> · <a href="docs/releases/v0.8.0-beta.md">v0.8.0 Beta</a> · <a href="docs/guide.zh-CN.md">使用指南</a> · <a href="CONTRIBUTING.md">参与开发</a></p>

![屿记的笔记库和编辑器，打开示例笔记《京都漫游计划》](docs/images/library.png)

屿记是面向 macOS 和 Windows 的本地 Markdown 笔记应用。打开一个文件夹就能搜索、分类和置顶里面的笔记。只想改一份文稿时，可以单独打开它，保存到原位置。无需注册，离线可用。当前界面为简体中文。

## 开始使用

从 [v0.8.0 Beta 版本说明](docs/releases/v0.8.0-beta.md) 查看下载文件名、校验方式和已知限制。[GitHub Releases](https://github.com/haoxiaomei0920/yuji-notes/releases) 中的应用压缩包可直接使用。GitHub 的 **Code → Download ZIP** 提供源码。

| 平台 | 使用方法 |
| --- | --- |
| macOS 13+ · Apple 芯片 | 解压后打开 `屿记.app`。应用使用本地临时签名，未经 Apple 公证。 |
| Windows 10/11 · x64 | 完整解压后运行 `Yuji/Yuji.exe`，保留同目录的资源和 DLL。未做代码签名，尚待 Windows 实机验证。 |

首次启动时，如果「文稿」或「文档」下还没有「屿记」文件夹，应用会创建它并放入九篇示例。建议先用示例体验编辑，再打开日常笔记库。重要文件请提前备份。

## 从第一篇笔记开始

- **直接排版**。选中文字使用工具栏，或在行首输入 `/`。试试 `/db` 插入待办，`/bg` 创建表格，`/glk` 插入提示块。
- **整理想法**。选中多级列表，点思维导图按钮。拖动节点调整层级和顺序，在「向右展开」和「同级并排」间切换。
- **管理笔记**。用文件夹、标签、星标和置顶组织笔记。按标题、正文或标签搜索。编辑时可切到专注模式。
- **单独打开文件**。支持 UTF-8 的 `.md` 和 `.markdown`。库外文稿独立打开，点「加入笔记库」才会复制到当前库。加入笔记库和另存为只复制文本，跨目录时请检查图片和相对链接。

| 拖动思维导图节点 | 编辑表格并粘贴多行数据 |
| --- | --- |
| ![春日旅行计划思维导图](docs/images/mindmap.png) | ![编辑行程表格](docs/images/table.png) |

<details>
<summary>查看独立文稿和文内查找</summary>

![独立打开旅行准备文稿](docs/images/document.png)

![在正文中查找并跳转，Electron 版在 Mac 上的运行截图](docs/images/search.png)

</details>

| 操作 | macOS | Windows |
| --- | --- | --- |
| 新建笔记 | ⌘ N | Ctrl+N |
| 在主窗口打开笔记库 | ⌘ O | Ctrl+O |
| 在主窗口打开文件 | ⌘ ⇧ O | Ctrl+Shift+O |
| 搜索笔记库 | ⌘ K | Ctrl+K |
| 文内查找 | ⌘ F | Ctrl+F |
| 查找和替换 | ⌘ ⇧ E | Ctrl+H |
| 切换 Markdown 源码 | ⌘ / | Ctrl+/ |

## 文件和隐私

普通笔记保存在文件夹里。应用会在停止输入约 350 毫秒后自动保存。检测到磁盘版本冲突时，会保留原件并另存你的修改。可在 [数据位置与恢复](docs/guide.zh-CN.md#数据位置与恢复) 查看草稿和缓存说明。

- 图片保存在 `assets/`，笔记库废纸篓在 `.yuji/trash/`。迁移时请关闭应用并复制整个文件夹。
- 标签和星标保存在 YAML 头部，置顶保存在本机。表格使用 Markdown 管道格式。颜色和重点标记使用内嵌 HTML，导图使用 `yuji-mindmap` 代码块。其他编辑器可能直接显示源码。
- 当前版本没有自动跨设备同步或内置加密。本地缓存和草稿可能包含笔记正文。

## 从源码构建

使用 Node.js 22、npm 和 Git。Mac 构建另需 Xcode Command Line Tools。Windows 打包需要 curl，首次构建时下载并校验 Electron。

```sh
npm ci
node --test tests/*.test.js
```

| 目标 | 命令 |
| --- | --- |
| 构建并启动 Mac 版 | `npm run build` 后运行 `npm start` |
| 运行 Mac 全套测试 | `npm test` |
| 构建 Windows x64 压缩包 | `npm run build:win` |

更多信息见 [贡献指南](CONTRIBUTING.md) 和 [思维导图方案记录](docs/思维导图可行性.md)。

## 许可和致谢

屿记源码使用 [MIT 许可](LICENSE)。感谢 React、CodeMirror、Mind Elixir、Lucide 和 Electron 的贡献者。依赖及样例图片各自的使用条款见 [第三方说明](docs/credits.md)。
