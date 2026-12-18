# 开发与部署

[项目首页](../README.zh-CN.md) · [English](development.md) · [贡献指南](../CONTRIBUTING.md) · [源代码](https://github.com/Doithoo/awesome-stars)

## 从现有收藏开始

CI 使用 Node.js 22。进入项目根目录，依次运行 `npm ci` 和 `npm run preview`，打开 [127.0.0.1:4173](http://127.0.0.1:4173/)。所有预览命令都只监听本机地址。`npm run dev` 和 `npm start` 使用 3000 端口，`npm run serve` 使用 8000 端口。

打开 `/?collection=interfaces` 检查精选专题。清空筛选后，按 <kbd>/</kbd> 输入「剪贴板」试试搜索。搜索支持空格分词、多语言同义词和英文拼写纠错。每页展示 24 个项目，电脑上点省略号、手机上点当前页码即可跳页。

## 按任务找代码

| 想修改的内容 | 对应文件 |
| --- | --- |
| 布局、主题与控件 | [页面结构](../index.html) 和 [样式](../styles.css) |
| 加载、地址参数与筛选 | [控制器](../app.js) 和 [浏览记录](../lib/browse.mjs) |
| 数据整理、排序与匹配 | [目录逻辑](../lib/catalog.mjs)、[搜索](../lib/search.mjs) 和 [推荐](../lib/discovery.mjs) |
| 卡片、详情和学习笔记 | [视图](../lib/view.mjs)、[阅读器](../lib/reader.mjs) 和 [个人收藏](../lib/library.mjs) |
| 专题、封面与中文介绍 | [阅读提示](../lib/collections.mjs)、[预览映射](../lib/previews.mjs) 和 [中文简介](../lib/introductions.mjs) |

[生成脚本](../scripts/update-awesome-list.mjs) 一起更新 [data.json](../data.json) 和 [data.md](../data.md)。每条公开记录的 `starred_order` 保留 GitHub API 返回的原始位置，便于跨语言分组还原收藏顺序。浏览器读取 JSON，通过 DOM 文本节点显示外部内容。只有展开 README 时才会请求原文。

## 维护多语言内容

[语言菜单](../lib/locale-menu.mjs) 读取浏览器语言或本地的 `awesome-stars.locale` 偏好。[语言模块](../lib/i18n.mjs) 按需加载译文并格式化数字和日期。网址中的 `lang` 始终用于筛选编程语言。

用英文原句作为键，在 [en.json](../locales/en.json) 和其他五份译文中同步添加条目，保留 `{name}` 等占位符。英文界面直接显示源码中的原句。静态控件在语言菜单里绑定，动态文案调用 `t()`。用户输入、筛选值、阅读状态标识和仓库名应保持原样。

新增精选项目时，将阅读提示写入六份词典，并以完整仓库名为键，在[中文简介](../lib/introductions.mjs)和各份 `locales/summaries.*.json` 中补充简介。缺少英文描述时可在[英文简介](../lib/english.mjs)中补充。测试前运行 `npm run assets:version`。

## 验证修改

```sh
npm ci
npx playwright install chromium
npm run test:all
npm run build
```

- `npm test` 检查数据生成、目录行为、页面结构、文档和发布流程。
- `npm run test:e2e` 用 Chromium 测试桌面和手机布局。切换工作目录后，请先关闭占用 4173 端口的旧预览服务。
- 新增前端文件引用时，按依赖顺序更新[站点清单](../scripts/site-files.mjs)。修改资源后运行 `npm run assets:version`，提交所有变动的引用。如果构建提示版本过期，重新运行该命令。
- 构建会核对内容哈希，重新生成 `dist/`，复制与预览服务一致的公开文件。站内链接使用相对路径，确保在 Pages 项目子目录也能加载。仅更新收藏数据时无需更新资源版本。

## 自动更新公开收藏

本地预览和测试直接使用仓库内的数据。仅同步时需要在仓库的 **Settings → Secrets and variables → Actions** 中添加名为 `API_TOKEN` 的密钥。建议使用只读 fine-grained PAT，仅配置用户级 **Starring: read** 权限。不需要读取仓库内容，不需要私有仓库访问权，也无需写入或工作流权限。不要在代码、日志、截图或问题反馈中暴露令牌。

生成脚本只处理明确标记为公开的记录，要求 `private === false` 且 `visibility === "public"`。私有、内部和公开状态未知的项目都会被排除。两个数据文件都会公开提交并发布，运行前请核对令牌所属账号。

## 发布到 GitHub Pages

1. 启用 GitHub Actions，在 **Settings → Pages → Source** 选择 **GitHub Actions**。
2. [Update awesome list](../.github/workflows/main.yml) 每六小时运行一次，也可在默认分支手动运行。测试通过后，同步任务使用 `API_TOKEN` 读取收藏，用限定权限的 `GITHUB_TOKEN` 提交变更的数据文件。
3. [Deploy static content to Pages](../.github/workflows/static.yml) 在推送 main、同步成功或手动运行时触发。只读测试任务上传已验证的站点文件，部署任务使用 Pages 写入权限及 OIDC 身份验证发布同一份文件。
4. 在 [Actions](https://github.com/Doithoo/awesome-stars/actions) 确认运行结果，再打开[线上专题](https://doithoo.github.io/awesome-stars/?collection=interfaces)。若数据仍是旧版，对照最近的同步提交和部署记录。数据无变化时不会产生新提交。
