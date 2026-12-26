# DSH × Calibre 书库

在 DeepSeek Harness（DSH）里打开 Calibre 书库：左侧栏点 **Calibre 书库**，主区域是插件绘制的书库界面，右侧是书库专用的 AI 对话。书库界面的数据全部走 DSH 自己的地址和登录，所以在 Desktop、局域网 IP、手机网关或 HTTPS 反向代理上打开 DSH 都能用。AI 可以读取当前页、审查书籍质量、把书显示成卡片，在你确认后把建议修正写回 Calibre。面向 **Calibre Content Server**（Calibre 自带的服务，8.x 与 9.x），不是 janeczku/Calibre-Web。

![书库网格视图：左侧书库，右侧书库专用对话](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/grid.webp)

| | |
|---|---|
| ![深色模式下的列表视图与分类栏](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/list.webp) | ![书籍详情：封面、出版信息、简介和质量评分](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/detail.webp) |
| 深色模式下的列表视图与分类栏 | 书籍详情 |
| ![AI 读取版权页后给出的元数据修改卡片](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/ai-review.webp) | ![两本书的保留与删除建议](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/decisions.webp) |
| AI 读版权页、查豆瓣后给出修改卡片，逐项勾选后写入 | 处置卡片：逐本选删除、修改或保留，确认后执行 |
| ![编辑元数据](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/edit.webp) | ![详情页删除确认](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/delete.webp) |
| 编辑元数据，保存栏固定在底部 | 详情页删除，书移到 Calibre 回收站 |

![设置 → Calibre 书库](https://raw.githubusercontent.com/jianyun8023/dsh-calibre-web/main/docs/images/settings.webp)

截图来自本地测试书库。书目、封面和 AI 建议均为演示数据。

## 安装

需要 DSH 0.3.0-rc.4 或更新版本（`engines.dsh` 为 `>=0.3.0-rc.4`，不设上限）。推荐从 npm 安装，这样以后可以直接在 DSH 的 **插件** 页更新：

```sh
dsh plugin --profile desktop add dsh-calibre-web
```

或者在 **插件 → 添加插件** 里输入 `dsh-calibre-web`。新版本发布后，插件页会显示「可更新」；pnpm 默认要等新版本发布满一天才安装它（`minimumReleaseAge`）。

其他安装方式不会出现更新按钮，升级要先卸载再重装：

- 从 GitHub 安装固定的提交：`dsh plugin --profile desktop add github:jianyun8023/dsh-calibre-web#<完整提交 SHA>`。
- 安装 [Release](https://github.com/jianyun8023/dsh-calibre-web/releases) 里的 tgz，或自己打包的 tgz，见 [docs/desktop-install.md](docs/desktop-install.md)。

换安装方式时先卸载已装的版本，DSH 不会覆盖同名插件。装好后在 **设置 → Calibre 书库** 里配置：

| 设置 | 说明 |
|---|---|
| Calibre 地址、用户名、密码 | 匿名服务器只填地址。密码存进 DSH 凭据（默认名 `CALIBRE_PASSWORD`），不写入配置文件。支持 Digest 和 Basic |
| 允许明文 HTTP 上的 Basic 登录 | 默认关闭。只在远程服务器用 `http://` 且 Calibre 要求 Basic 登录时需要；打开后密码以可还原的形式经过网络 |
| 书库 | 点“测试已保存的连接”后可以从列表里选 |
| 允许写回 Calibre | 默认关闭 |
| 允许删除书籍 | 默认关闭。打开后，详情页的「删除」按钮和处置卡片里确认的删除才能执行，书移到 Calibre 回收站 |
| 检查规则 | 每条规则可改等级或关闭；允许的语言和各类词表可编辑，“恢复默认规则”回到 CalibreMate 默认值 |

所有设置保存后立即生效，不用重启。

## 界面

- **布局**：宽屏可以用标题栏的「AI 对话」收起或展开右侧对话。窄屏默认显示书库，点「AI 对话」切换到对话，点「返回书库」继续浏览。点「让 AI 审查」会自动展开对话并填入草稿，仍需你确认发送。
- **浏览**：网格和列表两种视图；搜索框支持 Calibre 搜索语法，输入时会提示匹配的作者、标签、丛书和出版方；按 Calibre 的全部可排序字段排序，列表视图点表头即可排序；可切换书库和虚拟书库；可跳页，每页 24、48 或 96 本。
- **分类**：左侧按作者、标签、丛书、出版方、语言、评分和已存搜索浏览，显示数量，可按数量或名称排序，可筛选，可加载更多。窄窗口时分类栏变成抽屉。
- **审查**：可按审查结论筛选（有问题、待删除、待修正、待复核、合格），会检查当前搜索结果的前 5000 本。勾选封面多选书籍（按住 Shift 可连选），点「让 AI 审查」生成审查草稿。宽屏下，标题栏会显示本页的质量统计。
- **详情**：显示封面、作者、丛书、出版方、出版日期、评分、语言、页数、格式和大小、标识符链接（ISBN、豆瓣等）、自定义列、标签、简介，以及各维度质量分、命中的规则和建议修正。下方列出同丛书和同作者的其他书。点作者、丛书、出版方、语言或标签，会搜索同类的书。
- **编辑**：开启“允许写回 Calibre”后，可以在详情页编辑书名、作者、丛书和序号、出版方、出版日期、评分、语言、标签、标识符、简介，以及可编辑的自定义列。只提交改动过的字段。如果书在你编辑期间被别人改过，会提示你选择载入最新内容，或用自己的修改覆盖。简介按纯文本编辑，原简介里的格式会简化成段落和换行。
- **阅读**：“阅读”会在新标签页打开 Calibre 自带的阅读器，需要浏览器能直接访问 Calibre 服务器，在局域网里可以，通过手机网关不行。“在 Calibre 中打开”同理。
- **书库对话**：右侧对话固定在插件自己的「Calibre 书库」工作区里（目录 `~/.dsh/calibre-web/Calibre 书库`），不跟随主界面切换会话。工作区的 `AGENTS.md` 约束 AI 只能用书库工具：不读取本机的 Calibre 配置和数据库，不下载书籍文件。对话栏顶部可以开新对话，或在主界面打开当前对话。
- **共享视图**：当前书库、虚拟书库、搜索、排序、筛选、页码、打开的书和已选的书都保存在 DSH 主机上。AI 调用 `calibre_navigate` 后，所有打开着面板的浏览器约 2 秒内跟着切换；刷新页面也会回到原来的位置。
- **工具结果卡片**：AI 调用工具后，对话里显示书目、书籍详情、本页审查、全库审查和规则卡片，不显示原始 JSON。点卡片里的书名，左边书库就跳到这本书。
- **回答里的书籍卡片**：AI 在回答里写 ```` ```calibre-books ```` 围栏，内容为 `{"ids":[1,6]}`，就会显示成书籍列表；只有一本时显示详情卡片。
- **修正确认卡片**：写回开启时，审查结果附一张卡片，列出每本书将要做的修改。你点“应用”之后插件才写入；写入前会按当前规则重新核对每本书，内容变了的跳过，写入后读回确认。

## AI 工具

| 工具 | 作用 |
|---|---|
| `calibre_current_page` | 读取面板当前显示的内容：搜索、筛选、页码、选中的书，以及打开的书和它下方列出的同丛书、同作者的书 |
| `calibre_search` | 按 Calibre 搜索语法查书，只返回结果，不改动面板 |
| `calibre_get_book` | 按 ID 读取一本书的元数据、简介、自定义列和质量结果 |
| `calibre_navigate` | 操作书库面板：搜索、翻页、跳页、排序、每页数量、虚拟书库、按审查结论筛选、选择书籍、打开详情、返回列表、后退、切换书库、刷新 |
| `calibre_quality_rules` | 当前生效的规则、等级、词表和评分方式 |
| `calibre_audit_page` | 审查当前页，或用户选中的书（`selected: true`）；合格的书也会列出缺哪些字段 |
| `calibre_book_evidence` | 读取书籍 EPUB 里的 OPF 元数据和版权页（书名、著者、译者、出版发行、ISBN、版次、印次、定价、CIP），在内存里解析，不落盘 |
| `calibre_catalog_lookup` | 按 ISBN 或书名、作者在豆瓣查找候选，并标出和书库记录是否一致；可在设置里关闭 |
| `calibre_propose_changes` | 提出单本书的元数据修改，每项附证据来源；回答末尾出现确认卡片，逐项勾选后才写入 |
| `calibre_propose_decisions` | 对最多 50 本书逐本建议删除、修改或保留，附理由；回答末尾出现处置卡片，由你改选、确认后才执行 |
| `calibre_audit_library` | 审查全库或某个搜索结果（默认读 2000 本，最多 20000 本），包含重复检测 |

示例：「审查整个书库，列出问题最多的 10 本，用卡片展示。」「把本页能自动修正的都修了。」

## 审查规则

规则移植自 CalibreMate（`calibre-app` 的 `BookQualityEvaluator`，规则版本 2），代码在 `src/domain/quality.mjs`。书名归一化、丛书卷次识别、套装关键词和重复分组移植自 `DuplicateFingerprint`、`SeriesVolumeParser`、`SeriesVolumeDetector`、`BoxsetKeywords`，代码在 `src/domain/title-rules.mjs`。版权页读取移植自 `EPUBMetadataReader`（`src/infrastructure/epub-evidence.mjs`），豆瓣查询移植自 `DoubanScraper`（`src/infrastructure/douban.mjs`）。

插件在 CalibreMate 规则之外加了三条，规则版本因此是 `2.2`：
- 「书名含卷次但未设丛书」：例如《明朝那些事儿（第三部）》，会建议设丛书「明朝那些事儿」、序号 3。
- 「疑似套装书」：书名含套装、全集、全N册等，且没有 `cm_boxset` 标签。
- 「期刊/杂志」：书名带刊期（《环球科学》2019年03月号、2016年第3期、上半月刊、〈环球科学〉时间专刊、合订本、Vol. 3, No. 2），或标签是期刊、杂志、Magazine。默认待复核。杂志社出版的普通图书不算。

书名清理不会删掉期刊的刊期标记；书名里已经写了册数时，也不会再从后面的宣传语里补一个册数（CalibreMate 原规则会补）。

两边修改规则时需要同步，并升级 `RULE_VERSION` 或 `EXTENSION_VERSION`。设置改过规则后，版本号带上配置指纹，例如 `2.1+ab12cd34`。

- 结论分四级：待删除、待修正、待复核、合格，按命中规则里最严重的一条定。质量分满分 100，分九个维度。
- 自动修正只覆盖三类：清理书名噪声、删除推广或来源站标签、清空网址形式的出版社。
- 重复检测只在全库审查时进行：ISBN 相同算重复，归一化书名加第一作者相同算疑似重复。套装、特别版和同一丛书的不同卷不算重复。CalibreMate 还会比较格式和文件大小，这里没有实现。

## 安全边界

- 写入有五条路径，都需要操作者是书库所有者，AI 不能直接改书或删书：
  - 详情页的「删除」按钮：弹出确认框，确认后把这本书移到 Calibre 回收站；套装书会额外提醒。需要在设置里打开「允许删除书籍」。
  - 处置卡片：AI 对每本书给出删除、修改或保留的建议和理由，你可以逐本改选。删除要先勾选「我确认把这 N 本书移到 Calibre 回收站」才能执行。同一重复组至少保留一本，卡片和插件都会检查。执行前插件重新读取每本书，卡片生成后被改过的书会跳过。删除走 Calibre 的 `cdb/delete-books`，书进入书库的 `.caltrash`，可在 Calibre 桌面版恢复。删除需要在设置里打开「允许删除书籍」，修改需要打开写回。
  - 批量修正卡片：只改书名、标签、出版社、丛书和序号，需要打开写回，会话不能是只读模式。
  - 元数据修改卡片：逐项勾选，每项只在当前值仍等于卡片显示的值时才写入，写后读回核对。作者、书名、ISBN 原本有值时默认不勾选；原值是「未知」「Unknown」这类占位名时视为空，默认勾选。ISBN 字段里存的不是 ISBN（比如渠道编号）时，卡片可以把它清空，其他标识符保留。
  - 每项修改都要注明证据：版权页、OPF、豆瓣候选（`catalog:<id>`）或审查规则。网页搜索结果不算证据，插件会拒绝。
  - 卡片里同一本书或同一个字段重复出现、内容又相同时，插件按一条处理；内容不一致时，卡片会说明哪里有误，并提示让 AI 重新生成。
  - 你在详情页编辑并保存，需要打开写回。
- AI 拿不准该怎么处置时（例如留哪一本、某种语言要不要收），会先用 DSH 的提问卡片问你，再给处置卡片。
- 写入需要 Calibre 允许：有写权限的账号，或者在匿名访问时用 `--trusted-ips` 放行 DSH 所在机器的 IP（例如 `--trusted-ips 192.168.1.20`，可以写网段）。同一台机器也可以用 `--enable-local-write`。
- 浏览器只和 DSH 通信，不直接连 Calibre，也不在 DSH 页面里运行 Calibre 的脚本。书籍简介转成纯文本后才发给浏览器；封面只转发图片类型的响应。
- 插件接口 `/plugins/dsh-calibre-web/api/*` 只接受已登录的书库所有者。四个 JSON POST 接口分别负责切换视图（`navigate`）、保存编辑（`edit`）、移入回收站（`delete`）和记住书库会话（`session`）。编辑和删除各受对应开关控制。`calibre_navigate` 只改变面板显示的内容，不写入 Calibre。
- 只适合单个本机用户使用。不要把它放到共享的 DSH 上，也不要开放给公网。

## 开发

```sh
npm ci
npm run build:client  # 修改 client/ 或 src/shared/ 后重新生成客户端
npm test
node scripts/check-package.mjs
CALIBRE_BASE_URL='http://你的-Calibre-地址:端口/' ./scripts/preview-web.sh
```

服务端入口 `src/dsh-plugin.mjs` 负责组装各层。浏览器源码位于 `client/`，Rollup 仅用于开发，生成的 `src/dsh-client.js` 随源码一起提交，支持跳过安装脚本的发行包。详见[架构与依赖边界](docs/architecture.md)。

CI 在每次推送时检查 `src/dsh-client.js` 的语法、跑测试，并用 `scripts/check-package.mjs` 确认打包内容包含入口文件、组合包 patch 和所有相对导入。发布新版本：

```sh
npm version patch        # 或 minor、major、0.8.0-rc.1；会改 package.json 并打 v* 标签
git push --follow-tags
```

Release 工作流（`.github/workflows/release.yml`）核对标签与版本一致、重跑检查，用 npm 可信发布（trusted publishing，不需要 token）发布到 npm，再把 tgz 发到 GitHub Release。正式版打 `latest` 标签，DSH 只把它当作更新；带 `-` 的版本（如 `0.8.0-rc.1`）打 `next` 标签，并在 GitHub 上标为预发布。重跑工作流时，npm 上已有的版本会跳过。

npm 上的可信发布者配置为仓库 `jianyun8023/dsh-calibre-web` 的 `release.yml`（npmjs.com 包页 **Settings → Trusted Publisher**，或 `npx npm@11 trust list dsh-calibre-web`）。改仓库名或工作流文件名时要同步改这个配置，否则发布会失败。

`preview-web.sh` 用临时 DSH 配置启动 Web 版，不改动 `~/.dsh`，退出时删除临时配置。用 `DSH_WEB_HOST=<局域网 IP>` 可以从其他电脑访问（明文 HTTP，只在可信网络里用）。

从 0.3.x 升级时，配置里的 `nativePreviewPort` 和 `nativePreviewKey` 不再使用，可以删掉，留着也不影响。
