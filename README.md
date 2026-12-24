# FrameKit 占位图工坊

在线配置尺寸、背景色、文字色和圆角。预览后可以下载 PNG、复制图片链接或复制 HTML 标签。

## PNG 用法

- 基础尺寸：`/300x200.png`
- 颜色和文字：`/800x450/DBE4F1/364F75.png?text=Hello`
- 高清和圆角：`/800x450.png?retina=1&radius=24`，输出 1600 × 900 像素，圆角之外透明。
- 颜色是 3 位或 6 位十六进制，可在 URL 中追加 `,0` 至 `,255` 表示透明度。
- 单边不超过 4000 像素，总像素不超过 800 万；支持常用中英文、数字和常用彩色 Emoji（如 😁、👍、❤️、✨）。不支持的字符以方框显示。
- 原有不带扩展名的地址仍可用，返回格式同样为 `image/png`。建议新链接使用 `.png` 避免命中旧 SVG 缓存。
- URL 会随图片链接公开，避免将私密信息放入文字参数。

## 本地

需要 Node.js 18+。运行 `npm run dev`，打开 http://127.0.0.1:4174/；使用 `npm test` 测试。项目无运行时 npm 依赖。

## 部署

- **Cloudflare Pages**：构建命令 `npm run build`，输出目录 `dist/pages`。该目录里的 `_worker.js` 使用 Pages Functions advanced mode，首页与动态 PNG 同域。
- **微信云托管**：使用根目录 `Dockerfile`，容器端口填 `3000`。无需 Express 模板或额外 npm 依赖。
- `npm run build && npm run validate` 同时会验证 `dist/server/index.js` 和部署产物。

图片文字默认使用平滑的 Noto Sans SC 字形。字形许可见 [Noto Sans SC](third-party/NOTO.md) 和 [GNU Unifont](third-party/UNIFONT.md)。彩色 Emoji 素材来源及许可见 [Noto Emoji](third-party/EMOJI.md)。
