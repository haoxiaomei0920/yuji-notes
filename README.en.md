<p align="center"><img src="docs/images/icon.png" width="92" alt="Yuji Notes icon"></p>
<h1 align="center">Yuji Notes · 屿记</h1>
<p align="center">Keep a folder of notes or open a single Markdown file.</p>
<p align="center"><a href="https://haoxiaomei0920.github.io/yuji-notes/">Website</a> · <a href="README.md">简体中文</a> · <b>English</b> · <a href="https://github.com/haoxiaomei0920/yuji-notes/releases/tag/v0.8.0-beta">Download</a> · <a href="docs/releases/v0.8.0-beta.md">v0.8.0 Beta</a> · <a href="CONTRIBUTING.md">Contributing</a></p>

![A sample Kyoto travel note in the library](docs/images/library.png)

Yuji Notes is a local Markdown editor for macOS and Windows. Open a folder to browse, search, and pin notes, or edit one file in its own window. It works offline without an account. The interface is currently in Simplified Chinese.

## Getting started

See the [v0.8.0 Beta release notes](docs/releases/v0.8.0-beta.md) for package names, verification steps, and known limitations. Choose an application archive from [GitHub Releases](https://github.com/haoxiaomei0920/yuji-notes/releases). **Code → Download ZIP** contains the source.

| Platform | How to run |
| --- | --- |
| macOS 13+ on Apple silicon | Extract the archive and open `屿记.app`. The app is signed ad hoc and has not been notarized by Apple. |
| Windows 10/11 x64 | Extract the entire archive and run `Yuji/Yuji.exe`. Keep all resources and DLLs together. This unsigned build still needs testing on a Windows machine. |

On first launch, the app creates a folder named `屿记` under Documents with nine sample notes if the folder does not already exist. Try the samples first and back up important notes before using the beta.

## Writing and organizing

- **Format as you write.** Select text and use the toolbar, or type `/` at the start of a line. Try `/todo`, `/table`, and `/callout`.
- **Turn outlines into diagrams.** Select a nested list and use the mind map button. Drag branches to reorder or reparent them and switch between two layouts.
- **Organize a folder.** Use tags, stars, and pins. Search titles, bodies, and tags across the library, or find and replace text in the current document.
- **Edit a standalone file.** Open UTF-8 `.md` and `.markdown` documents. Files outside the library save in place. The `加入笔记库` button copies the document into the library. Both import and Save As copy text only. Check relative links and attachments after changing folders.

| Mind map layout | Table editor |
| --- | --- |
| ![Travel plan with draggable branches](docs/images/mindmap.png) | ![Editing a travel itinerary](docs/images/table.png) |

<details>
<summary>Standalone documents and in-note search</summary>

![A standalone document](docs/images/document.png)

![Find results in the Electron build running on macOS](docs/images/search.png)

</details>

| Action | macOS | Windows |
| --- | --- | --- |
| New note | ⌘ N | Ctrl+N |
| Open library from main window | ⌘ O | Ctrl+O |
| Open files from main window | ⌘ ⇧ O | Ctrl+Shift+O |
| Search library | ⌘ K | Ctrl+K |
| Find in document | ⌘ F | Ctrl+F |
| Find and replace | ⌘ ⇧ E | Ctrl+H |
| Toggle Markdown source | ⌘ / | Ctrl+/ |

## Your files

The app saves about 350 milliseconds after typing stops. If the file has changed on disk, the editor saves your changes as a separate conflict copy. Close the app before copying the entire library, including `assets/` and `.yuji/trash/`.

Tags and stars use YAML front matter. Pins stay on each device. Tables use Markdown pipes, colors and highlights use inline HTML, and maps use `yuji-mindmap` fenced blocks. Other editors may display the markup. There is no built-in cloud sync or encryption. Local drafts and caches may include note contents.

## Build from source

Install Node.js 22, npm, and Git. Building the Mac app requires Xcode Command Line Tools. The Windows packager uses curl to download Electron and checks its SHA-256 digest.

```sh
npm ci
node --test tests/*.test.js
```

- Run `npm run build` followed by `npm start` on macOS. Use `npm test` for the full Mac test suite.
- Run `npm run build:win` to produce the Windows x64 archive.

See the [contribution guide](CONTRIBUTING.md) for the project layout and tests.

## License

Yuji Notes is released under the [MIT License](LICENSE). Thanks to the contributors to React, CodeMirror, Mind Elixir, Lucide, and Electron. See [third-party credits](docs/credits.md) for dependencies and the sample photograph.
