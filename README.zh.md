# social-clipper

浏览器用户脚本，将社交媒体帖子裁剪为可复用的写作/研究素材。

## X Social Clipper

文件：`tools/x-social-clipper.user.js`

适用于 X/Twitter 页面的 Tampermonkey 脚本。收集当前页面 DOM 中可见的帖子，并导出为 Markdown 或 JSON。

### 采集内容

- 当前页面可见的普通帖子
- 点击展开"显示更多"后的长帖子
- 打开 `/status/...` URL 时的完整线程页
- 基础元数据：作者、账号、时间、URL、媒体图片 URL、可用时的原始互动数据

### 使用方法

1. 安装 Tampermonkey。
2. 打开 Tampermonkey 管理面板 → 点击 **新建脚本** → 粘贴 `tools/x-social-clipper.user.js` 的内容 → 保存。
3. 打开 `x.com` 或 `twitter.com`。
4. 滚动页面，直到所需帖子/线程可见。
5. 点击 **Expand** 展开可见的长帖子文本。
6. 点击 **Collect** 采集。
7. 通过 **Copy MD**、**Copy JSON** 或 **Download** 导出。

### 使用边界

- 本脚本不自动滚动，也不批量抓取。
- 不调用 X 私有 API。
- 仅提取浏览器 DOM 中可见的内容。
- 长帖子和线程建议手动打开帖子/线程页并展开内容后再采集。
- 请遵守 X 服务条款、版权及隐私规定；裁剪内容仅供个人研究/写作笔记使用，转载需获得授权。
