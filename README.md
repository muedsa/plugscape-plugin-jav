# plugscape-plugin-jav

[Plugscape](https://github.com/muedsa/plugscape) 的媒体源插件。

## 功能

- **插件首页**：解析站点首页的精选轮播和「新发布」「最近添加」等卡片栏目；轮播没有标题，固定显示为「精选」。
- **筛选目录**：支持「类型 / 年份 / 演员 / 排序」四组筛选，排序组必选且默认「每周观看」；翻页游标就是站点页码。
- **搜索**：按关键词搜索作品，参与 Plugscape 聚合搜索。
- **详情**：解析标题、副标题、封面（同时作为背景图）、详情信息行、按站点分集展开的播放线路和右侧相关视频。
- **取流**：把播放页地址换成真实媒体地址，并按媒体域名的要求带上 Referer。
- **诊断日志**：初始化、首页/目录/搜索/详情/取流与解析失败都会写入宿主日志；URL 只记录 origin 和 path，查询参数不会进入日志。

## 取流

详情页的播放器参数里给出每一集的外站播放页地址：

```
https://<播放域名>/e/<播放编号>?poster=<百分号编码的封面地址>
```

插件从中取出播放编号和 `poster`（保持原样编码，不解码），请求同一域名下的换流接口：

```
GET https://<播放域名>/stream?poster=<原样传回的 poster>&id=<播放编号>
→ {"status":"ok","media":{"stream":"https://…/video.m3u8","vtt":"https://…/preview.vtt"}}
```

`media.stream` 作为播放地址返回，`kind` 按扩展名判定（当前为 `hls`）。媒体域名只放行播放域名作为来源，缺少 Referer 会直接返回 403，因此播放描述固定带上 `Referer: https://<播放域名>/` 和 Chrome UA。

播放编号会过期：换流接口对失效编号返回 404，插件转成 `NOT_FOUND` 并提示重新进入详情页。如果剧集缺少播放页地址（例如升级前保存的记录），取流会重新请求详情页，再按集数解析一次。

## 开发

需要 pnpm 12.25.1 与 Node.js 24+。

```sh
pnpm install
pnpm run typecheck
pnpm test
pnpm run build      # 生成 dist/main.js
pnpm run package    # 生成 dist/plugscape-plugin-jav-1.0.0.zip
```

`@plugscape/sdk` 与 `@plugscape/testing` 来自 GitHub Packages，首次安装需要具有 `read:packages` 权限的 `NODE_AUTH_TOKEN`（或 `GITHUB_TOKEN`）。项目 `.npmrc` 只声明了 `@muedsa` 的 registry；pnpm 会忽略仓库级的 token 配置，请把 `//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}` 放进用户级 `.npmrc`，或通过环境变量提供令牌。

构建使用 esbuild 的 JS API（只有 JS API 能挂载插件），HTML 解析交给宿主原生 DOM 接口，单文件 ESM 只保留 `@plugscape/sdk` 为外部依赖。

## 敏感字符串

仓库里不保存站点域名和内容敏感文案，源码写成 `DECODE("<Base64>")`：

```ts
export const SITE_URL = DECODE("<站点地址的 Base64>");
```

`scripts/decode.mjs` 提供 esbuild 插件，在 `onLoad` 阶段把整个调用替换成解码后的字符串字面量，因此 `dist/main.js` 里是可直接运行的明文，而源码和注释里不会出现这些内容。`src/globals.d.ts` 声明 `DECODE` 的类型，测试环境由 `test/setup.ts` 注入运行时实现（Vitest 不经过构建插件）。

构建结束会再检查一遍产物，仍有 `DECODE(` 说明漏替换，会直接失败，避免插件在运行时报 `DECODE is not defined`。

### 测试

测试使用 Vitest，直接运行 TypeScript：

```sh
pnpm test        # vitest run
pnpm test:watch  # 监听模式
```

`vitest.config.ts` 关闭了测试文件并行，避免多个文件同时安装 mock 宿主和共享插件模块状态导致干扰；并通过 `test/setup.ts` 给构建期常量提供运行时实现。

覆盖：首页轮播与网格栏目、回退选择器、卡片去重与非作品链接过滤、目录筛选参数与翻页游标、搜索第一页与回退选择器、详情（标题/海报/详情行/多集展开/播放器参数封面回退）、播放器参数的两层转义解析、取流（成功、按集请求、缺少参数时重新解析、播放编号过期、接口状态异常）、网络错误与解析失败和工具函数。网络请求由 `@plugscape/testing` 的模拟宿主响应，DOM 查询由测试内的原生 DOM 模拟实现（`test/dom.ts`，基于 `node-html-parser`）。

## 安装

1. 构建并打包：`pnpm run package`。
2. 在 Plugscape 打开「插件源 → 安装插件」，选择 `dist/plugscape-plugin-jav-1.0.0.zip`；安装后在插件列表里显示为「JA视频源」。
3. 启用插件后可「进入」查看插件首页。

同一插件 ID 安装更高版本即可更新，收藏和观看记录会保留。
