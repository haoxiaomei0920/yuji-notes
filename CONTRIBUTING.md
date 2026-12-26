# 参与屿记开发 · Contributing

欢迎用中文或英文提交问题和改进建议。Issues and pull requests are welcome in Chinese or English.

## 报告问题 · Report a bug

请提供应用版本、操作系统和芯片架构，注明是在笔记库还是独立窗口中遇到问题，附上复现步骤、预期结果和实际表现。编辑问题最好提供能触发问题的最小 Markdown 示例。请用虚构内容替换私人笔记、路径和截图中的个人信息。

Include the app version, OS, CPU architecture, window type, steps, expected result, and actual result. Use a short, fictional Markdown example. Remove private paths and personal information from screenshots and logs.

## 本地开发 · Local development

Use Node.js 22 and npm. Run the following commands from the project root.

```sh
npm ci
node --test tests/*.test.js
```

| 目录 | 内容 | Purpose |
| --- | --- | --- |
| `web/` | 编辑器、笔记界面、Markdown 读写 | Shared React UI, CodeMirror and Markdown models |
| `native/` | macOS 窗口和本地存储 | Swift, AppKit, WebKit and SQLite |
| `windows/` | Windows 窗口和本地存储 | Electron main process, preload bridge and storage |
| `tests/` | 单元测试和应用内测试 | Unit tests and desktop integration tests |
| `samples/` | 首次使用的示例笔记 | First-run fixtures used by tests |
| `scripts/` | 应用构建与许可声明 | Build and notice generation |

### macOS

安装 Xcode Command Line Tools。`npm run build` 生成 `build/屿记.app`，`npm start` 打开本地应用。`npm test` 会构建并依次打开测试窗口，使用临时笔记库。运行期间尽量保持测试窗口的焦点。

Install Xcode Command Line Tools. Use `npm run build` and `npm start` to launch the app. The full `npm test` suite uses temporary libraries and native windows. Let those windows keep focus during selection and keyboard tests.

### Windows

`npm run build:win` 使用 curl 获取固定版本的 Electron 并校验 SHA-256，生成 `build/win-x64/Yuji.exe` 和压缩包。已有完整构建时，可用 `npm run build:win-ui` 更新应用文件。使用 Electron 45.8.2 开发版运行 `electron tests/windows.cjs`，测试临时目录中的窗口及编辑器。

Use `npm run build:win` for a complete x64 build. The first run downloads Electron with curl and verifies its digest. Use `npm run build:win-ui` for subsequent UI changes. Run `electron tests/windows.cjs` with a development copy of Electron 45.8.2 after building. Test Windows file associations and Recycle Bin behavior on Windows itself.

## 贡献代码 · Submit a change

1. Fork 仓库，从 `main` 新建分支。用一个 PR 解决一个明确的问题。
2. 修改文件读写、格式或快捷键时，增加复现测试。请保留原文件的未知元数据，并测试外部修改冲突。
3. 在 PR 中说明用户能感受到的变化、验证方式、测试平台和未验证项。界面修改请附使用示例数据的截图。
4. 不要提交本地笔记库、凭据、签名证书、依赖目录或应用压缩包。变更运行依赖后，用 `node scripts/notices.js > THIRD_PARTY_NOTICES.txt` 更新许可清单。

Branch from `main` in your fork and keep each PR focused. Cover changes to persistence, formatting or keyboard behavior with regression tests. Explain user-visible changes, what you tested and on which platforms. Include sample-data screenshots for UI changes. Keep personal data, credentials, build artifacts and dependencies out of commits. Regenerate the notices file when runtime dependencies change.

贡献的项目代码沿用 [MIT 许可](LICENSE)。Contributions to the project code use the [MIT License](LICENSE).
