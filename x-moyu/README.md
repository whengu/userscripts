# x-moyu — X.com 摸鱼阅读模式

把 x.com（及 twitter.com）的信息流压成纯内容阅读页：去掉左右两栏与各种浮层，去掉推广、升级引导、发帖框、认证徽章和关注按钮，信息流居中加宽、图片整体缩放，互动栏只留「喜欢」和「书签」。

需要临时回到原样（搜索、发帖、看趋势）：右下角 `🐟 阅读模式` 小按钮，或按 `Alt+X`，一键还原再一键切回。

## 安装

1. 装好 Tampermonkey；Chrome / Edge 需要在扩展详情页打开「允许用户脚本」。
2. 点开 [x-moyu.user.js](https://raw.githubusercontent.com/whengu/userscripts/main/x-moyu/x-moyu.user.js) 的 raw 链接，在篡改猴弹出的页面里点安装。
3. 刷新已打开的 x.com 标签页。

**要自动更新就必须走链接安装**。脚本头的 `@updateURL` 指向本仓库 raw 地址，但篡改猴只在「通过链接安装」时把它登记成更新来源；把代码复制粘贴进去装的脚本没有来源记录，永远不会去检查更新。装好后把鼠标悬在右下角 `🐟` 按钮上，提示里的 `v版本号` 就是当前实际在跑的版本，可据此确认在线更新有没有落地。

本地改动会被在线更新覆盖。想只让主页信息流生效，可以把脚本头的 `@match https://x.com/*` 改成 `@match https://x.com/home*`，但这处改动属于本地改，下次更新会被仓库版本盖回去——要长期保持就得在仓库里改。

## 配置

脚本顶部 `CONFIG` 块，每项都有中文注释，改完保存刷新即生效。常用的几项：

| 配置项 | 默认 | 说明 |
|---|---|---|
| `contentWidth` | `760px` | 信息流最大宽度，想更宽写 `900px` 或 `min(900px, 92vw)` |
| `mediaScale` | `0.6` | 推文图片/视频整体缩放倍数，`1` = 不缩 |
| `keepActions` | `['like', 'bookmark']` | 互动栏保留哪些动作，可选 `reply` / `retweet` / `like` / `views` / `bookmark` / `share`；`[]` = 整条隐藏 |
| `hideLeftNav` / `hideRightPanel` | `true` | 左栏导航 / 右栏趋势与推荐；右栏里有顶部搜索框 |
| `hideAds` / `hideUpsell` / `hideComposer` | `true` | 推广卡片 / 升级与推送引导卡片 / 发帖框 |
| `hideAvatars` / `hideVerifiedBadges` / `hideFollowButtons` | `true` | 头像（连头像槽一起收）/ 认证徽章 / 关注与私信按钮 |
| `tweetFontSizePx` / `tweetLineHeight` | `0` | 正文字号与行高，`0` = 用 X 默认 |
| `stealthTitle` / `stealthFavicon` / `grayscale` | 关闭 | 改标签页标题、换中性图标、整站灰度 |
| `toggleHotkey` | `alt+x` | 整体开关的组合键；X 自带快捷键是裸键，带修饰键不冲突 |

## 已知限制

- 选择器依赖 X 的 `data-testid`（内部实现，随时可能改名）。失效是**静默降级**：某一条规则不生效，不会白屏。重新取选择器的方法见 [DESIGN.md](DESIGN.md) 的「取证方式」一节。
- 顶部搜索框挂在右栏里，随右栏一起隐藏；要搜索按 `Alt+X` 临时还原。
- `:has()` 是硬依赖（Chrome/Edge 105+、Firefox 121+、Safari 15.4+）。不满足时推广卡片与头像槽规则失效，其余不受影响。
- 「加入列表」按书签（bookmark）实现。X 的「更多 → 添加到列表」在卡片菜单里，本脚本没有处理。
- 未在真机验证：窄屏（< 500px）移动布局、GIF/视频推文的缩放效果。
- 只做界面层面的隐藏，不调 X 的接口、不抓取内容。

## 设计与验证

为什么选这些选择器、踩过的坑（虚拟列表复用节点导致的误杀、媒体块靠百分比撑比例所以不能直接缩放图片）、以及逐条验证结果，都在 [DESIGN.md](DESIGN.md)。

## License

MIT
