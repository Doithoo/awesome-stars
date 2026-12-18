# Awesome Stars

一个可搜索、响应式展示 Doithoo 收藏仓库的目录。公开界面使用英文，目录每六小时自动更新。

[在线网站](https://doithoo.github.io/awesome-stars/) | [源代码](https://github.com/Doithoo/awesome-stars) | [MIT 许可证](LICENSE) | [英文版](README.md)

## 项目简介

界面延续英文，提供卡片和紧凑列表两种浏览方式。宽屏每行最多显示三个仓库，手机上使用单列布局。

- 每页显示 24 个项目，点击页码、箭头或按键盘左右键翻页。桌面点击省略号、手机点击当前页码可直接跳转。修改搜索、筛选或排序后会回到第一页。
- 复制地址可分享当前页。浏览第二页及之后的内容时，浏览器会记住页码和筛选条件。再次打开首页可点 Resume 继续浏览。新增收藏后，同一页上的项目可能有变化。
- 按 `/` 跳到搜索框，空格分开的关键词会同时匹配仓库名、作者、简介、标签或语言。可叠加语言筛选与排序。
- 按用途浏览六个主题分组，再用语言缩小范围。分组依据仓库名、简介和 GitHub 标签里的关键词，可能重叠或遗漏。「全部」和搜索保留所有仓库。
- 点击立体星，从所有符合当前条件的项目中随机打开一个。封面是根据项目资料和本地素材生成的插画，实际界面请以项目网站为准。
- 点击仓库名访问 GitHub，点击封面或简介查看完整资料、收藏项目或打开 README。详情中的关联推荐来自整个目录，每行标出共同标签或分组。点击 Back 回看上一个项目，按 `Esc` 关闭详情。
- 点击书签图标把仓库加入本机的 Bookmarks。书签、视图和深色模式偏好保存在当前浏览器，不会改动 GitHub 上的 Star。禁用本地存储时，这些偏好仅在当前页面有效。
- 地址栏保留搜索、主题、语言、排序和书签筛选开关。复制链接可以恢复筛选条件，书签内容不会随链接分享。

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
