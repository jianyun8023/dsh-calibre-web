# 架构与依赖边界

DSH 通过包根入口加载 `src/dsh-plugin.mjs`，通过 `./client` 加载 `src/dsh-client.js`。内部文件路径不属于包的公开接口。

## 服务端

| 位置 | 职责 | 可直接依赖的项目模块 |
| --- | --- | --- |
| `src/dsh-plugin.mjs` | 组装每个插件实例，处理配置更新和连接释放 | host、application、infrastructure |
| `src/host/` | DSH 配置、工具描述和输出、卡片协议、HTTP 鉴权和状态码 | application、domain、shared |
| `src/application/` | 书库视图、查询、审查、证据读取、提案和确认后的操作 | domain、shared 中的书库和规则定义 |
| `src/domain/` | 质量评分、书名分析、元数据比较、简介转换和错误类型 | shared 中的书库和规则定义 |
| `src/infrastructure/` | Calibre 和豆瓣访问、EPUB 解析、凭据与配置读取、工作区文件 | domain、shared |
| `src/shared/` | 浏览器和服务端共用的规则定义、书库编号约束和通信常量 | 仅同层，不加载 Node 或 DSH |

服务端入口创建一份 `runtime`、`view` 和 `queries`。HTTP 和 AI 工具读取同一份视图，分别决定哪些字段交给浏览器或模型。工具用 `queries.search` 做独立查询，只有导航操作改变视图。新增两端共用的书籍字段时，先看 `application/book-card.mjs`。工具和 HTTP 处理器之间不互相导入。

应用层通过 `runtime.client()` 获取当前连接，避免长时间持有配置更新前的客户端。入口将豆瓣客户端和 EPUB 读取函数注入各自的用例。网络请求、响应大小限制和 Calibre URL 拼装集中在基础设施层。

## 修改书库

- 手动编辑和删除经过 HTTP 所有者检查，再由 `application/edit-book.mjs` 检查写入或删除开关。编辑冲突返回最新书籍，删除读回确认后才清理视图和选中状态。
- AI 工具只生成提案。`domain/metadata.mjs` 的 `planChanges` 接收已经读到的书籍，单本和批量使用同一套字段及证据规则。批量提案一次读取所有条目。
- `host/proposals.mjs` 将提案编码为卡片。`host/action-cards.mjs` 处理确认、重复提交、失败重试和结果记录。执行时重新检查开关，按卡片类型调用应用层，重新读取书籍并核对改动。成功或部分成功后使视图缓存失效。

## 浏览器

`client/index.js` 注册插件，`panel.js` 管理书库专用会话，`settings.js` 管理设置草稿。`library/` 和 `cards/` 分别维护书库界面与对话卡片，均通过 `core/` 访问请求、状态和通用组件。客户端只从服务端目录导入 `src/shared/`。

- `core/api.js` 按 `document.baseURI` 构造同源地址。`api` 和 `post` 对失败响应抛出含错误码的异常。`submit` 保留响应体，供编辑器处理 HTTP 409 等情况。
- `core/library-state.js` 为每次 DSH 工厂调用创建独立的视图存储。多个面板共享轮询，最后一个面板卸载后停止轮询。选择书籍时只更新视图，保留已加载的书目。
- 修改 `client/` 或 `src/shared/` 后运行 `npm run build:client`，提交源码和生成文件。DSH 运行时提供 React，发布包无需安装 Rollup。

## 检查

`npm test` 会检查依赖方向、循环、不可达模块和客户端产物一致性，并在模拟宿主中比对客户端与服务端注册的工具和卡片。修改分层时同步更新 `test/architecture.test.mjs`。运行 `node scripts/check-package.mjs` 检查入口、patch 和相对导入是否随包发布。用临时配置预览的命令见 [README](../README.md#开发)。
