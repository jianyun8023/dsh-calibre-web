# DSH × Calibre 页面 Agent

目标是复用原站的整个书库界面，而不是重写阅读器。当前原型面向 **Calibre Content Server 9.14.0**（Calibre 自带的服务），不是另一个项目 janeczku/Calibre-Web。旧的 [全站功能规划](docs/v1.md) 保留作为目标，接口不互换。

## 在 Mac 上试用

需 Node.js 22+ 和 DeepSeek Harness 0.3.0-rc.4。默认调用已安装应用自带的 CLI；可通过 `DSH_BIN` 指定其它路径。

```sh
npm ci
CALIBRE_BASE_URL='http://你的-Calibre-地址:端口/' ./scripts/preview-web.sh
```

打开终端输出的 DSH Web 地址。在右侧栏打开 **Browser**，粘贴终端输出的 Calibre 预览地址。原站首页可以切到书库列表；也可在预览地址后加 `#library_id=library&panel=book_list`，按实际库 ID 替换 `library`。用自己的 DSH 会话模型试用；不要公开转发终端中的本地访问链接。Ctrl-C 停止测试。脚本用临时配置，不改 `~/.dsh`，不自动配置模型。

| DSH 工具 | 能做什么 |
|---|---|
| `calibre_current_page` | 读取实际渲染的当前列表、搜索结果或详情；不会重搜来猜当前页 |
| `calibre_get_book` | 通过原生 JSON API 读取当前页指定书籍的有限元数据 |
| `calibre_navigate` | 搜索、上一页／下一页、打开当前列表中的详情、返回列表或后退 |
| `calibre_draft_title` | 在已经打开的原生编辑表单中填标题草稿，不点保存 |

示例：「在右边的 Calibre 页面搜系统架构；如果有下一页就翻一页，再告诉我你看到的是哪一页。」翻页命令的回执代表浏览器接手操作；工具应再读页面确认内容已更新。

### 安全边界与限制

- 实验集成只接一个本机用户、一个预览页、一个无需登录的受信 Calibre Content Server。临时桥只监听 127.0.0.1，预览在独立来源中运行。不会转发账号 Cookie 或授权头，不解除上游的嵌入限制。不要放到共享 DSH 或开放给公网。
- 本机只读转发使用严格的路径白名单。原生界面的 `/interface-data/more-books` 虽是 POST，但在 9.14.0 中仅查询、翻页；其余写端点、会话设置、下载和阅读器不转发。打开编辑模式不保证有权限；草稿只改浏览器内存，不支持保存。需要真实编辑时应另建带权限的测试书库，再做确认和保存流程。
- 看见的结果来自原站 DOM 与对应查询响应的交叉验证。视图不一致、预览失联或停在未支持的页面时，不把旧书目当作当前结果。本版不自动推送整页内容到模型；一次工具调用只返回必要字段。没有书架写入、选中项同步或阅读器。
- 单测：`npm test`。源码参考：[Calibre 9.14.0 当前书库页请求](https://github.com/kovidgoyal/calibre/blob/v9.14.0/src/calibre/srv/code.py)；[DSH rc.4 侧栏浏览器](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-sidebar-browser/README.md)。
