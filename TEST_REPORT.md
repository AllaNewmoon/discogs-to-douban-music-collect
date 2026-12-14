# D2D 0.7.1 — 厂牌兜底修复验证

基于 0.7.0 原始源码，只调整 Discogs 厂牌缺失回退、豆瓣旧草稿的出版者兜底，以及后台草稿保存兜底；无新增采集功能或额外弹窗。

- 页面有真实厂牌：保留。
- 页面无厂牌、Discogs API 返回有效厂牌：保留 API 真实值。
- 页面和 API 均无厂牌：自动填 `Self-Released`，不调用 `window.prompt`。
- Discogs 和 Bandcamp 的缺失厂牌草稿：后台均兜底 `Self-Released`。
- 旧版厂牌空白草稿：豆瓣填写时也使用 `Self-Released`。

以下内容为原版 0.7.0 的历史测试记录。

---

# D2D 0.7.0 — 本地测试报告

## 测试边界

测试源代码：原 D2D v0.6.3 → v0.7.0 小版本修改。测试全部使用本地 JS 运行时和离线模拟 DOM，**没有真实登录豆瓣、没有连接 Bandcamp 网站，也没有验证外部图像服务器的实际下载成功率**。下载接口通过浏览器接口模拟确认调用及其参数。

## 已执行测试

| 测试 | 结果 | 覆盖内容 |
| --- | --- | --- |
| JS 语法检查 | PASS | 7 个 JS 文件 |
| `bandcamp_auto.test.js` | PASS | 首个 Tag、日期、厂牌缺省值、显式厂牌、OG 封面优先、相对图片地址、禁止非 HTTP 图片地址、`art_id` 兜底 |
| `drafts.test.js` | PASS | Discogs / Bandcamp 草稿隔离、Bandcamp 保存时的 `Self-Released` 兜底、明确厂牌保留、后台下载消息 |
| `genre_mapper.test.js` | PASS | 原有风格映射 |
| `label_api.test.js` | PASS | Discogs API 厂牌解析（模拟） |
| `label_content.test.js` | PASS | Discogs 厂牌页面解析 |
| `paste_parser.test.js` | PASS | Bandcamp 可见文字兜底解析 |
| `publisher.test.js` | PASS | 豆瓣出版者字段写入、Bandcamp 空厂牌自动填写 `Self-Released`、Discogs 空值不被改写 |
| `ui_bandcamp_auto_offline.py` | PASS | 专辑和单曲一键 Collect、先请求封面下载后保存草稿、文件名、当前页跳转、下载失败不阻断录入 |
| `ui_douban_offline.py` | PASS | 两步填写；Bandcamp 有厂牌/无厂牌、Discogs 回归；草稿隔离 |
| Manifest 和 ZIP 校验 | PASS | `version: 0.7.0`、权限、路径和压缩包完整性 |

## 待真实浏览器验收

1. 任意真实 Bandcamp `/album/` 页面点击 Collect，检查 `Ctrl+J` 中是否成功下载对应封面，文件名及图像内容是否正确。
2. 任意真实 Bandcamp `/track/` 页面点击 Collect，检查封面与艺人、标题是否对应。
3. 一个有明确厂牌的页面，确认豆瓣出版者保持真实名称。
4. 一个没有厂牌的页面，确认豆瓣出版者填入 `Self-Released`。
5. 再检查 Discogs Collect 和豆瓣两步填写，确保未受影响。

> 注意：`chrome.downloads.download()` 创建任务的成功响应不等于下载文件最终完成。若图片服务器拒绝下载或 Chrome 安全策略拦截，需要查看浏览器下载记录。
