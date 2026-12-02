# X Clean Feed

去除 X（Twitter）信息流里推广推文（Promoted / 广告）的用户脚本。

不发请求、不上报数据、不需要任何扩展权限，单个 `.user.js` 文件，可以逐行读完。

**安装：** [Greasy Fork](https://greasyfork.org/zh-CN/scripts/608615) ｜ [直接安装（raw）](https://raw.githubusercontent.com/NEO-CC-OSS/x-clean-feed/main/x-clean-feed.user.js)

## 它和别的去广告脚本有什么不一样

大多数同类脚本用 CSS 把广告那条 `display: none` 掉。X 的时间线是虚拟列表——行高在渲染时算好就不再重测，藏掉一条广告会留下约 **500px 的空白**，滚动还会跳。

这个脚本在数据层解决：X 的广告是直接塞在 GraphQL 时间线响应里的，条目 `entry_id` 形如 `promoted-tweet-<id>-<hash>`。脚本在 `fetch` / `XMLHttpRequest` 返回时把这类条目从 JSON 里删掉，React 根本不会为它创建节点——**没有空白，没有跳动的滚动位置**。

另一个现实原因：Edge / Chrome 正在淘汰 Manifest V2，完整版 uBlock Origin 在这些浏览器上已经走到尽头，uBO Lite 又不支持这类 JSON 改写规则。用户脚本是这些浏览器里目前还能这么干的方式。

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（篡改猴）或 Violentmonkey
2. 打开 [Greasy Fork 页面](https://greasyfork.org/zh-CN/scripts/608615)，点「安装此脚本」
3. 刷新 x.com

通过 Greasy Fork 安装会自动更新；直接用 raw 链接安装的不会。

## 覆盖范围

| 位置 | 是否覆盖 |
|---|---|
| 首页 For You | ✅ |
| 首页 Following | ✅ |
| 推文详情页的回复 | ✅ |
| 搜索页、个人主页、其他时间线 | ✅ |
| 广告曝光 / 互动上报（`api.x.com/1.1/promoted_content/`） | ✅ 直接拦掉 |

## 隐私

- 不碰账号：不点赞、不关注、不发帖
- 不请求任何外部服务器，不收集、不上报任何数据
- `@grant none`，不申请任何用户脚本 API 权限

## 调试

脚本默认静默。想看它干了什么，在控制台执行：

```js
localStorage.setItem('xcf-debug', '1')
```

刷新后，命中广告会打印 `[x-clean-feed] removed N <endpoint>`。关掉：

```js
localStorage.removeItem('xcf-debug')
```

## 失效了怎么办

X 改前端结构时脚本会失效（广告重新出现，但页面不会坏——所有异常都做了静默降级）。

1. 先刷新页面，确认不是缓存
2. 打开控制台执行上面的调试命令，看是否还有 `removed` 输出
3. 提一个 [Issue](../../issues)，附上：浏览器版本、脚本版本、哪条时间线有广告

## 原理来源

数据层删条目的思路来自 [andrizan/ublock-filter](https://github.com/andrizan/ublock-filter)（CC0-1.0）的 uBlock Origin JSONPath 规则。本项目把它移植成不依赖 uBlock 的用户脚本，使只有 MV3 扩展的浏览器也能用。

## 许可

MIT
