# Awesome Stars

一个可搜索、响应式展示 Doithoo 收藏仓库的目录。公开界面使用英文，目录每六小时自动更新。

[在线网站](https://doithoo.github.io/awesome-stars/) | [源代码](https://github.com/Doithoo/awesome-stars) | [MIT 许可证](LICENSE) | [英文版](README.md)

## 项目简介

界面延续英文，提供卡片和紧凑列表两种浏览方式。宽屏每行最多显示三个仓库，手机上使用单列布局。

- 每页显示 24 个项目，点击页码、箭头或按键盘左右键翻页。桌面点击省略号、手机点击当前页码可直接跳转。修改搜索、筛选或排序后会回到第一页。
- 首页的 Resume 会恢复筛选条件，并按仓库编号定位上次浏览的项目。新增 Star 导致项目换页时也能继续浏览。旧版页码记录仍然可用。
- 按 `/` 搜索，空格分开的词需要同时匹配。支持中文简介、常用中英同义词和英文拼写纠错。方向键选择建议，回车确认。聚焦空搜索框可以查看或清空最近搜索。
- 用途筛选来自仓库关键词。Collections 提供六组精选专题，也支持私人专题。在项目详情展开 Add to collection 即可添加项目和推荐理由。
- 点击星形随机打开匹配的项目。详情里用左右键连续浏览，按 `Esc` 返回。技术标签在站内筛选，推荐参考具体用途、共同技术和专题。
- 部分封面展示项目官网截图、短动效或命令行示例。点击 Live Preview 访问项目网站。展开 Read README 时才向 GitHub 请求公开文档，快读显示纯文本节选，完整内容可在 GitHub 查看。
- 点击书签后可添加私人备注和学习状态。在 Bookmarks 中选择 Export backup 可导出书签、备注及私人专题 JSON。取消书签会保留备注，重新收藏即可查看。以上内容、搜索历史、已读位置和偏好均保存在当前浏览器，清除站点数据会将其删除。分享筛选链接不会带上备注或书签列表。
- 封面预览和中文短介绍按仓库全名维护，独立于定时同步。新增项目默认使用本地插画和 GitHub 原始介绍。预览素材来自相应项目网站，相关标志和界面归原作者所有。

## 架构与文件

- `index.html` 提供语义化页面结构，`styles.css` 定义响应式视觉系统。
- `app.js` 管理加载、筛选、排序与分页状态。
- `lib/discovery.mjs` 负责主题匹配、封面选择和关联项目排序。
- `lib/catalog.mjs` 负责数据标准化和查询，`lib/view.mjs` 使用安全 DOM API 渲染内容。
- `data.json` 是浏览器读取的分组数据，`data.md` 是自动生成的 Markdown 目录。每个公开仓库的 `starred_order` 保存其原始 GitHub API 顺序，使跨语言分组的“最近收藏”排序保持准确。
- `scripts/update-awesome-list.mjs` 从 GitHub API 读取星标并原子更新两个数据文件。
- `.github/workflows/main.yml` 更新数据，`.github/workflows/static.yml` 测试并部署 GitHub Pages。

这种模块化结构将数据、状态和 DOM 渲染分离；页面只加载运行所需的静态资源和 JSON，减少有效载荷，并避免把外部数据作为 HTML 注入。

## 本地开发

CI 和自动化测试以 Node.js 22 为目标；本地开发请使用兼容的当前 Node.js 版本：

```bash
npm ci
npm run preview
```

预览地址为 `http://127.0.0.1:4173`。`npm run dev` 可在端口 3000 启动本地服务。所有服务命令使用 lockfile 中固定的本地 `serve` 依赖。

修改前端资源后，运行 `npm run assets:version` 并一并提交更新后的引用。脚本根据文件内容生成版本号，先处理图片和模块，再更新引用它们的样式、脚本和页面，避免回访时混用旧缓存。`npm test` 会校验版本号，定时更新收藏数据不受影响。

## 自动更新与部署

在仓库的 `Settings > Pages` 中将 Source 设为 GitHub Actions，并启用 Actions。`Update awesome list` 每六小时自动运行一次，也支持手动触发；更新通过测试后，其作用域受限的 `GITHUB_TOKEN` 提交 `data.json` 和 `data.md`。`Deploy static content to Pages` 在主分支更新后再次执行测试，使用最小权限的 Pages 写入权限和 OIDC 部署身份验证发布 GitHub Pages。

## API Token 安全

在 `Settings > Secrets and variables > Actions` 创建名为 `API_TOKEN` 的 Repository secret。根据 token 类型和 GitHub 界面，仅配置读取用户星标所需的最小用户级 `Starring: read` 只读权限；fine-grained PAT 不需要仓库内容、仓库写入、Workflow 或私有仓库访问权限。不要在代码、日志、截图或 issue 中暴露 token。

作为纵深防护，生成器只发布 API 元数据中明确标记为公开的条目；私有、内部或公开状态未知的条目都会自动排除。但 token 仍然不应具有任何私有仓库访问权限。`data.json` 和 `data.md` 的所有生成内容都会公开提交并由站点发布，因此请将任何生成输出视为公开信息。

## 测试

```bash
npm ci
npx playwright install chromium
npm run test:all
```

也可以分别运行 `npm test`（数据生成、目录逻辑、DOM 安全和工作流契约）与 `npm run test:e2e`（Chromium 中的搜索、筛选、排序、分页和响应式交互）。

## 许可证

项目采用 [MIT 许可证](LICENSE)。
