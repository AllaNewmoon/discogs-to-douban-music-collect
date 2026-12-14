# D2D v0.7.1 — Discogs & Bandcamp → Douban Music

Chrome Manifest V3 扩展：在 Discogs / Bandcamp 发行页辅助整理音乐资料，并在豆瓣音乐新建条目页面自动填写。**只填写，不自动提交最终条目。**

## 0.7.1 修复：Discogs 缺失厂牌不再弹窗

- Discogs Collect 在页面和 API 都无法识别厂牌时，**直接写入 `Self-Released`**，不显示厂牌输入提示框。
- Bandcamp 保持相同的缺失厂牌默认值；有真实厂牌时优先保留原值。
- 旧草稿如果厂牌为空，豆瓣出版者填写时也统一使用 `Self-Released`。
- 其余 Collect / Search / 封面 / Tags / 草稿 / 豆瓣填写功能不变。

## 0.7.0 本次升级

**仅对 Bandcamp 流程新增/加强以下行为：**

1. **Collect 自动启动封面下载。** 从当前专辑或单曲页读取封面地址，优先使用 `og:image` 等元数据，兼容可见图片、延迟加载及页面内的 `art_id`。点击 Collect 后通过现有的 Chrome `downloads` API 启动下载，再保存草稿并在**当前标签页**打开豆瓣。
2. **厂牌为空默认 `Self-Released`。** 已识别到明确的厂牌时保持原值；无厂牌或只有 `N/A` / `unknown` 等占位信息时使用默认值。采集解析、后台草稿保存、豆瓣出版者填写三处都有兜底。
3. **下载失败不会中断录入。** 无法找到封面或下载无法启动时仍进入豆瓣，并在豆瓣第二步展示提示。浏览器确认“已创建下载任务”不代表文件最终下载完成，可在 `Ctrl+J` 下载记录中检查。

Discogs 的 Collect、Search、厂牌 API 兜底、多艺人支持、Tags 首标签映射、独立草稿及豆瓣两步自动填写保持原有流程。

### 使用

1. 进入 `*.bandcamp.com/album/...` 或 `/track/...`，刷新页面。
2. 点击左上角 **Collect**，无需复制/粘贴，也不弹出录入窗口。
3. 插件尝试在 Chrome **下载目录**保存 `专辑名 - 艺人.jpg`（或源图片对应的 `png/webp/jpeg` 扩展名），然后在当前标签页跳转豆瓣音乐新建页。
4. 豆瓣两步表单会读取这次采集的独立草稿并自动填写；提交前请自行检查发行信息、封面和 `Self-Released` 是否准确。
5. 右上角 **Search** 保持原行为：直接到豆瓣搜索。

**说明：本版自动下载封面文件，并不自动将文件上传至豆瓣。** 图片缺失或浏览器拦截下载时，可以通过豆瓣提示与 `Ctrl+J` 排查。

## 安装与升级

1. 解压 ZIP，打开 `chrome://extensions`，启用“开发者模式”。
2. 禁用旧的 D2D 版本，以免同一个页面出现多个 Collect 按钮。
3. 点击“加载已解压的扩展程序”，选择包含 `manifest.json` 的 **`D2D-0.7.1`** 文件夹。
4. 刷新 Discogs、Bandcamp 和豆瓣页面后再测试。
5. 若更新的是原有扩展目录，可以覆盖旧文件后在扩展管理页点击“重新加载”。

本次没有新增浏览器权限：继续使用已有的 `storage`、`downloads` 及 Discogs API 权限。

## 字段策略

| 字段 | Bandcamp 处理方式 |
| --- | --- |
| 专辑/单曲名与艺人 | 当前页面标注的名称；不凭空猜测 |
| 曲目与时长 | 优先内嵌曲目信息，其次可见曲目列表 |
| 发行日期 | 仅使用有效完整日期 |
| 流派 | 按 Bandcamp Tags **第一个 Tag** 优先映射；不使用后续标签投票 |
| 厂牌 / 出版者 | 显式厂牌优先；缺失时 **Self-Released**，标记 `labelIsDefault: true` |
| 介质 | 能确认数字版时填 Digital，否则保留未知 |
| 封面 | 尝试识别并通过浏览器启动下载；不自动上传豆瓣 |
| /track/ | 按单曲生成草稿；专辑内曲目是否独立建条请人工核实 |

**`Self-Released` 只是用户指定的默认文本，不等于已经确认该发行确为独立发行。**

## 项目文件

- `manifest.json`：Chrome 扩展清单。
- `background.js`：独立草稿、Discogs 厂牌 API 兜底、封面下载。
- `content.js`：Discogs Collect 与豆瓣两步自动填写。
- `content_search.js`：Discogs Search。
- `genre_mapper.js`：共享音乐流派映射。
- `bandcamp_paste_parser.js`：可见文本解析兜底。
- `bandcamp_page_parser.js`：Bandcamp 页面元数据、厂牌与封面地址识别。
- `bandcamp_auto.js`：Bandcamp Collect / Search、封面下载请求及同标签跳转。
- `tests/`：Node.js 单元测试和 Playwright 离线页面测试。

## 本地测试

在项目根目录执行：

```bash
node tests/bandcamp_auto.test.js
node tests/drafts.test.js
node tests/genre_mapper.test.js
node tests/label_api.test.js
node tests/label_content.test.js
node tests/paste_parser.test.js
node tests/publisher.test.js
```

在安装了 Playwright 与 Chromium 的 Linux 测试环境，可运行：

```bash
python3 tests/ui_bandcamp_auto_offline.py
python3 tests/ui_douban_offline.py
```

Windows / PyCharm 可使用 `py tests/ui_bandcamp_auto_offline.py` 等命令，但脚本目前将浏览器路径指定为 Linux 的 `/usr/bin/chromium`，在 Windows 上运行前需调整成实际的 Chromium 路径。测试不会访问真实 Bandcamp 或登录后的豆瓣页面。测试结果参见 `TEST_REPORT.md`。

## Bandcamp 政策提醒

Bandcamp 的 [Acceptable Use and Moderation Policy](https://get.bandcamp.help/en/articles/15263124-bandcamp-s-acceptable-use-and-moderation-policy) 禁止使用脚本等自动化方式抓取其文本、媒体或其他内容；**个人、非商用目的也没有明确豁免**。0.7.0 的页面读取及自动封面下载可能不符合其政策。本项目没有反爬绕过、批量扫描或自动登录逻辑；如果必须确保遵守该政策，应使用 0.6.1 的人工提供数据方式，或先取得明确授权。
