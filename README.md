# Inky — local screenshot redaction for Orca

![Inky sidebar panel in Orca covering sensitive screenshot lines with opaque fills](images/cover.png)

An [Orca](https://github.com/stablyai/orca) Community Plugin that redacts
screenshots locally: cover sensitive text with solid opaque fills or
source-independent decorative tiles, inspect the flattened PNG preview, then
save or copy it. Zero uploads, zero network access, zero extra permissions.

## What it does

- **Sidebar panel** (`Inky`) — open a screenshot with `Ctrl+V` or the file
  picker, drag boxes over anything sensitive, preview the flattened result at
  full size, zoom in to check edges, then Save PNG / Copy.
- **Custom image editor** (`Inky`) — opens `.png`, `.jpg`, `.jpeg` and `.webp`
  files directly in the same UI; exports a full-size flattened PNG.
- Three cover styles:
  - **Solid** — opaque `#242223` fill, no color picker needed.
  - **Color** — opaque fill in a color you choose (hex).
  - **Tiles** — a fixed 12 px, seven-color decorative pattern.
- Undo / redo, zoom, pan, fit, and clearing all boxes before exporting.
- Limits: 64 MiB, 20 megapixels, 16,384 px per side. Bilingual UI (中文 / EN).

## Why it is safe by design

- **Never samples your pixels** — solid fill, color fill, and the fixed-palette
  tiles are computed from constants and box coordinates only. The original
  pixels under a box are overwritten, not blurred, mosaicked from the source,
  or averaged.
- **Opaque replacement** — every pixel inside a box is rewritten to full alpha
  (255) before the style is applied; nothing transparent or semi-transparent
  from the source survives inside a box.
- **Flat export** — the exported file contains only `IHDR`, `IDAT`, and `IEND`:
  no text chunks, metadata, EXIF, animation chunks, or edit history.
- **Byte-identical verification** — the panel's built-in **Run test** button
  exports PNGs from synthetic inputs that differ only inside the box and checks
  the outputs are byte-identical; a control with one pixel changed outside the
  box must differ. In the documented test record, the two positive samples
  export with identical SHA-256 digests for each of the three styles (for
  example solid fill: 2,823 bytes, `7dfc2db2873ed583…` for both samples).
- **Sandboxed UI** — declared as `sandboxed-ui` with `capabilities: []` and a
  strict Content-Security-Policy (`connect-src 'none'`, `default-src 'none'`).
  No network requests, no filesystem capability: saving goes only through
  Orca's own `files.saveAs` dialog after you click Save.

## Install

### From Orca's Community Plugins marketplace

1. Open **Orca Settings → Plugins → Community Plugins**.
2. Search **Inky** and choose **Install / Enable**.
3. Review the permissions prompt — Inky requests no extra permissions.

### From the command line

```sh
orca plugin install https://github.com/Pr1p/orca-inky.git --approve
```

The plugin installs as `pr1p.inky` and requires Orca `>=1.4.246`.

### From a local checkout

```sh
git clone https://github.com/Pr1p/orca-inky.git
cd orca-inky
orca plugin validate .
orca plugin install . --approve
```

## Usage

- **Panel:** open the Inky panel in Orca's right sidebar, then paste a
  screenshot with `Ctrl+V` or pick a file. Drag over sensitive lines; switch
  between Solid / Color / Tiles as needed. Review with **Preview**, zoom in to
  check edges and surrounding context, then **Save PNG** or **Copy**.
- **Editor:** open a PNG / JPG / WebP image with the Inky editor
  (`orca plugin open pr1p.inky --editor <image.png>`), redact, and save the
  flattened PNG.
- With no image loaded, click **Try terminal sample** to explore the UI, or the
  shield button at the bottom to run the built-in redaction test.

Inky is manual by design: it does not auto-detect or auto-cover sensitive
information, and it does not inspect your image for missed clues. Always check
edges and surrounding context before sharing an export. Edits live only for
the current image; switching or closing the panel discards them.

> Known host limitation: Orca currently intercepts OS file drags onto HTML
> panels, so drag-and-drop only works in the standalone page/browser. Use
> `Ctrl+V` or the file picker in the Orca panel.

## Files

| File | Purpose |
| --- | --- |
| `orca-plugin.json` | Plugin manifest (panel + custom image editor) |
| `index.html` | Sidebar panel UI (self-contained, inline CSS/JS) |
| `editor.html` | Custom image editor UI (self-contained) |
| `engine.mjs` | Redaction/PNG engine source of truth; both HTML files inline the same function |
| `engine.test.mjs` | Node tests: engine parity with both HTML entries, geometry, fill, PNG roundtrip |
| `images/cover.png` | Marketplace cover image |

No build step and no runtime dependencies.

## Run the tests

Requires Node 18+ (uses `CompressionStream` / `DecompressionStream`).

```sh
node --test engine.test.mjs
```

The test suite checks that both `index.html` and `editor.html` embed the exact
same engine function as `engine.mjs`, and verifies coordinate projection,
outward rounding, clipping, empty-box rejection, RGBA erasure for all three
styles, overlap ordering, and PNG encode/decode roundtrip.

## 中文简介

**Inky** 是一个本地截图打码 Orca 插件：在右侧栏面板中粘贴（`Ctrl+V`）或选择图片，
也可以用自定义图片编辑器直接打开 PNG / JPG / WebP。手动拖框遮挡敏感文字，支持：

- **实心**：不透明 `#242223` 纯色覆盖；
- **填色**：自选颜色不透明覆盖；
- **拟马赛克（Tiles）**：固定 12 px 七色调色板装饰块，**绝不从原图取色**。

三种样式都会先把框内像素覆写为完全不透明，再写入样式；导出为扁平 PNG
（仅含 `IHDR`、`IDAT`、`IEND`，不含文本块、元数据或编辑记录）。面板内置
「验证打码」会用两张仅框内不同的合成图逐字节比较导出结果，并验证框外改一像素后
结果不同；实测记录中，每种样式的两张正例导出文件 SHA-256 完全相同。

**安装**：Orca 设置 → 插件 → 社区插件 → 搜索 `Inky`；或命令行：

```sh
orca plugin install https://github.com/Pr1p/orca-inky.git --approve
```

插件声明 `sandboxed-ui`，`capabilities` 为空，无网络与文件系统权限，仅在你点击
「另存 PNG」时通过 Orca 的 `files.saveAs` 保存。需要 Orca `>=1.4.246`。

**测试**：在仓库目录运行 `node --test engine.test.mjs`。

Inky 只做手动遮挡，不做自动识别，也不判断是否漏遮；导出前请自行放大复查边缘与上下文。

## License

[MIT](LICENSE) © 2026 Pr1p
