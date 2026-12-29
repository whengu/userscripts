# x-moyu — 设计与取证

记录这个脚本为什么这么写、依赖站点的哪些结构、失效后怎么重新定位，以及验证到什么程度。改动脚本前先读这份。

## 1. 需求与真实目标

需求：浏览 x.com 时移除社交媒体元素，举例「左右两边的非信息流部分」，其余自行研究。后续追加：图片缩小、把喜欢和收藏放出来、**评论要能用并且要能分层切换**。

分层的形式由用户定：阅读 / 互动 / 原站三档循环，不记忆档位（刷新回默认），互动档只放开评论入口而首页发帖框继续隐藏。

真实目标：把 x.com 从「社交平台」压成「纯内容阅读器」——降低视觉上的社交属性（头像、互动数字、关注按钮、推广、升级引导），并让信息流占据可用宽度。

明确不做：

- 不做「老板键 / 伪装成工作页面」的整屏遮罩（另一套 UI，收益不明确）
- 不改 X 的接口、不批量取数据、不搬运内容
- 不点开「敏感内容」类闸门：原本计划的 `contentDisclosureButton` 自动点击，实测那个 testid 是**发帖框里的「内容披露」按钮**（发布侧工具），自动点它属于误伤，功能已删除
- 推文详情、个人主页、搜索页不作为验收对象：需求只管主页信息流。脚本仍对整站生效，但不保证这些页面的观感

## 2. 取证方式（可复现）

不记录行号快照（重构即失效）。任何时候要重新确认结构，在 x.com 页面控制台执行下面三段：

```js
// 1) 三栏骨架 + 关键容器几何
['header[role="banner"]', 'main[role="main"]',
 '[data-testid="primaryColumn"]', '[data-testid="sidebarColumn"]']
  .forEach(s => { const e = document.querySelector(s); const r = e?.getBoundingClientRect();
    console.log(s, r && `${Math.round(r.x)} ${Math.round(r.width)} maxw=${getComputedStyle(e).maxWidth}`); });

// 2) 当前页面全部 data-testid（选择器的唯一可靠来源）
console.log([...new Set([...document.querySelectorAll('[data-testid]')]
  .map(e => e.getAttribute('data-testid').replace(/-\d+$/, '-N')))].sort().join(' | '));

// 3) 信息流每个卡片的身份（判断是不是广告 / 引导模块）
document.querySelectorAll('[data-testid="primaryColumn"] [data-testid="cellInnerDiv"]')
  .forEach((c,i) => console.log(i, [...new Set([...c.querySelectorAll('[data-testid]')]
    .map(e => e.getAttribute('data-testid')))].join(','), '|', c.textContent.slice(0,50)));
```

取证覆盖的页面类型：主页时间线、推文详情、搜索、个人主页。

## 3. 结构契约（实测依据 → 使用的选择器）

| 目标 | 依据 | 选择器 |
|---|---|---|
| 左栏（导航 / 发帖 / 账号） | `header[role=banner]` 是 flex 行的第一列，占约 440px（内层 275） | `header[role="banner"]` |
| 右栏（趋势、推荐关注、相关用户、顶部搜索框） | `div[data-testid="sidebarColumn"]`，在 `main` 内，宽约 350 | `[data-testid="sidebarColumn"]` |
| 信息流列 | `div[data-testid="primaryColumn"]` 有 `max-width`，祖先还有若干层固定宽度 wrapper | 见脚本布局段 |
| 窄屏底部导航 | `[data-testid="BottomBar"]`（桌面端高度为 0，但仍在 DOM） | 同名 testid |
| Grok 抽屉 / 私信抽屉 | `#layers` 下的 `[data-testid="GrokDrawer"]`、`[data-testid="chat-drawer-root"]` | 同名 testid |
| Premium 全屏遮罩 | `[data-testid="paywallScrim"]`，fixed 全屏，会拦截点击 | 同名 testid |
| 互动区 | 每张 `article` 内 `role="group"`，是 `flex + space-between`；子节点 testid 为 `reply` / `retweet` / `like` / `bookmark`，浏览量是一个指向 `/analytics` 的链接，分享按钮只有本地化 `aria-label` | `article [role="group"]` |
| Grok 悬浮按钮 | 无 testid；`aria-label` 含品牌名（品牌名各语言都出现，可当作例外） | `button[aria-label*="Grok"]` |
| 头像 | `[data-testid="Tweet-User-Avatar"]`，其父元素是固定宽度的头像槽，只藏子元素会留下缩进 | `div:has(> [data-testid="Tweet-User-Avatar"])` |
| 认证徽章 | `[data-testid="icon-verified"]` | 同名 testid |
| 关注 / 私信按钮 | 卡片内 testid 形如 `<userId>-follow`；个人主页头部是 `userActions`、`sendDMFromProfile` | `[data-testid$="-follow"]` 等 |
| 推广卡片 | 卡片内含 `[data-testid="placementTracking"]` 与四个 impression-pixel；另有叶子节点文本恰为「广告」（其他语言为 Promoted / 推广） | CSS `:has()` + JS 文本判定 |
| 升级 / 推送引导卡片 | 卡片内含 `[data-testid="inlinePrompt"]` | `:has()` 规则 |
| 发帖框 | 容器往上若干层全是无名 div；输入框 `tweetTextarea_*` 与发帖按钮 `tweetButtonInline` 有稳定 testid | 取二者最近公共祖先 |
| 撰写 / 评论弹窗 | 信息流里点「回复」不跳详情页，而是路由到 `/compose/post` 并弹出独立弹窗，挂在 `#layers` 下（**不在 `primaryColumn`、也不在 `main` 内**）。弹窗里的输入框 `tweetTextarea_0*`、`fileInput`、`gifSearchButton`、`createPollButton`、`geoButton`、`contentDisclosureButton`、`Tweet-User-Avatar`、`icon-verified` 与首页发帖框**同名**；只有发送按钮不同：首页 `tweetButtonInline`，弹窗 `tweetButton` | 信息流内部规则统一加 `primaryColumn` 前缀；弹窗只按 `#layers` 下的抽屉 testid 单独处理 |
| 媒体块尺寸 | 媒体块高度由内联 `padding-bottom: X%` 这类**百分比撑比例**决定。对 `tweetPhoto` 或图片本身加 `zoom` / `max-width`，会「宽度缩了、高度不变」把图压扁；且 `zoom` 会被百分比解析抵消，实测等于没生效 | JS 给「只含媒体的最外层容器」打 class，CSS 只对它限宽 |

两条影响全局的结论：

- 布局是「flex 行 + `main` 内若干层固定宽度 wrapper」。隐藏左右两栏后**必须**同时放开这些 wrapper 的宽度，否则信息流仍被钉在原来的固定容器里偏左。更里面还有一层带 `max-width` 的时间线流，也要一起放开，不然列宽变了而推文没变。
- `aria-label` 全部随界面语言变化，不能作为默认依据；只有 `data-testid` 和 `role` 稳定。
- 同名的 `data-testid` 会跨容器复用：撰写与评论用的是同一套发帖组件，发帖框规则写成全局的，就会把评论弹窗掏成一个打不了字的空框（v1.2 及之前就是这样）。**因此「信息流内部」的规则必须限定在 `primaryColumn` 里**，JS 的定位查询也一样——否则弹窗会被判成发帖框。

## 4. 设计

分层原则：**能用 CSS 声明式解决的绝不用 JS**。X 是虚拟列表，节点不断重建，JS 打补丁会漏。

**样式层**：`document-start` 注入一个带 `id` 的 `<style>`，规则全部由「当前档位的配置」生成。切档靠重写 `textContent` 与 `HTMLStyleElement.disabled` 实现——JS 打的类名也依赖同一张样式表里的规则，所以切到 `off` 就全部还原。推广与引导卡片用 `:has()` 表达。

**JS 层**只做 CSS 表达不了的三件事：推广卡片的文本判定、发帖框与媒体块的定位、档位切换与隐身。

- `MutationObserver` + 防抖，每轮**重新求值**，不给节点记永久账。React 会复用 `cellInnerDiv`，一旦按「这张卡上次判过」跳过，被复用成普通推文的节点会带着隐藏类永久消失——这是本脚本最容易出现的误杀，靠「重新求值 + 条件不再成立就撤销 class」避免。
- 推广判定 = 卡片内有 `placementTracking`（CSS 承担），或存在文本恰为「广告 / 推广 / 促销 / Promoted / Ad / Advertisement」的**叶子节点**，且不在正文、用户名、链接、卡片内。用精确匹配而不是包含匹配，避免误伤正文里恰好提到「广告」的普通推文。
- 发帖框 = 输入框与发帖按钮的最近公共祖先；媒体块 = 从 `tweetPhoto` 向上爬到「父容器里出现正文」为止。两者都带保险：容器里含正文或含卡片就放弃，宁可漏改不可误杀。两者的查询都限定在信息流列内，否则会把评论弹窗当成发帖框。
- 隐身项只在有档位生效时执行（`off` 档承诺「页面交回 X」）；但标题与 favicon 是文档级替换，切档不会立刻还原，靠刷新恢复——已写进已知限制。

**作用域**：规则分两类。两栏、底部导航、抽屉、付费墙遮罩在信息流之外，全局生效；其余（互动栏、头像、徽章、发帖框、Grok、翻译按钮、字号…）一律带 `primaryColumn` 前缀。这条是硬约束，理由见 §3 末。

**档位**：模式不是散开关的开关表，而是**配置块之间的差异**。`CONFIG.modes` 的每个块只写与顶层默认值的差异，键的书写顺序就是循环顺序，`off` 固定在末尾且解析为「无配置」——不产出任何规则、清掉所有 JS 标记、把样式表清空并 `disabled`。加一档就是加一个块，不需要动切换逻辑。档位不持久化：刷新回到 `CONFIG.mode`，避免引入第二个配置来源（会出现「改了文件却没生效」）。

**切换与隐身**：

- 切换入口：右下角浮动按钮 + 组合键（默认 `Alt+X`，X 自带快捷键是裸键，带修饰键不冲突），两者都是「切到下一档」；在输入框/富文本里不响应，且**如果按键已被别处 `preventDefault` 就放弃**——这条让位规则避免了两个脚本抢同一个键时各响应一次互相抵消，代价是同一份脚本重复安装时后装的实例收不到按键（表现为快捷键失灵，删掉重复副本即可）。
- 隐身项（默认全关）：覆盖标签页标题、替换 favicon、整站灰度。favicon 替换要带「已经是我们的图标就不再动」的闸门，否则 `head` 变化的观察会由替换自身触发，变成无限循环。

## 5. 风险

- `data-testid` 是 X 的内部实现，随时可能改名 → 按「静默降级」设计：选择器失配只是某项不生效，不白屏；重取方法见 §2。
- 隐藏右栏会带走顶部搜索框（实测它挂在 `sidebarColumn` 里）。缓解：切到 `off` 档。
- 同一份脚本装多份会互相干扰：两个实例共用同一个 `<style>` id 与类名，且快捷键互相让位。不做进程级去重（篡改猴没有跨实例通信的正当手段），只在说明里给出识别与清理方法。
- 媒体缩放依赖「内联 `padding-bottom` 撑比例」这个结构。X 若改用 `aspect-ratio`，同为宽度驱动，仍然成立；若改成 JS 量尺寸写死像素，则需要回来改这里。
- 未验证：窄屏移动布局；GIF/视频推文的具体缩放效果（种子选择器已覆盖 `video`，但验证时视口内没有视频推文）。

## 6. 验证方法

篡改猴不便于自动化，因此按「同一段代码、同一条执行路径」验证：把脚本文件原样注入真实页面（等同 `@grant none` 的注入路径），逐项看几何与可见性。这个注入时机比篡改猴更苛刻（页面已渲染完才注入），能过就代表不依赖挂载时序。

断言以几何与可见性为准，不靠「看起来对」：两栏不可见；`primaryColumn` 宽度等于配置值且水平居中；互动栏只剩配置的动作；推广卡片不可见而普通推文卡片数量不减少（防误杀）；媒体块宽高比不变。再补交互回归：滚动到底继续加载、`Alt+X` 能整体还原再恢复。

## 7. 验证结果

### v1.3.0（评论可用 + 三档，真实页面）

| 断言 | 结果 |
|---|---|
| 阅读档与旧版行为一致 | 通过（信息流按配置 760px 居中；互动栏只剩喜欢与书签；发帖框、头像、认证徽章隐藏；左右栏隐藏） |
| 规则作用域已收紧 | 通过（生成的 CSS 中发帖框等规则带 `primaryColumn` 前缀，且不含针对弹窗输入框的全局规则） |
| 互动档放开回复 | 通过（回复按钮可见可点，喜欢与书签保留，转帖与浏览量仍隐藏；发帖框与左右栏保持隐藏） |
| 评论弹窗可用 | 通过（弹窗在 `#layers` 下、不在信息流列内；输入框有实际尺寸且 `contenteditable=true`，占位提示、工具栏、发送按钮齐全，被回复的原推文在弹窗内；首页发帖框仍隐藏） |
| `off` 档完全还原 | 通过（样式表清空并 `disabled`；左右栏、发帖框、头像全部回来；信息流回到 X 原生宽度；互动栏六个动作全可见；JS 打的隐藏类与媒体标记数归零，且延时复查仍为零，无残留） |
| 关闭档切回阅读档 | 通过（规则重新生成，媒体块重新标记、发帖框重新塌陷——证明切换时的记账清理到位，否则第二次开启不会再处理） |

未单独复验：`Alt+X` 的三档循环。验证页面上同时跑着两个更早版本的篡改猴副本，它们先注册按键监听并 `preventDefault`，本实例按设计让位，因此这一项在「只装一份」的环境下才成立（按键通路本身在 v1.2 验证过，本次只是把动作从开/关换成循环）。

弹窗只验到「可见、可编辑」，**没有真的发布过任何评论**。

### v1.1.0（2026-12-02，真实页面）

| 断言 | 结果 |
|---|---|
| 左栏 / 右栏不可见 | 通过（左栏、右栏、搜索框、Premium 遮罩、Grok 抽屉全部隐藏） |
| 信息流宽度与居中 | 通过（按配置 760px，左右留白基本相等，按布局视口精确居中） |
| 卡片未被误杀 | 通过（隐藏的只有带 `placementTracking` 的推广卡片，普通推文一张不少） |
| 互动栏只留喜欢 + 书签 | 通过（回复 / 转帖 / 浏览量 / 分享隐藏；喜欢保留计数且可点击，书签可用） |
| 发帖框 | 通过（只拆零件会留一条空带，找公共祖先整块塌陷后归零） |
| 媒体缩放 0.6 | 通过（单图与多图条宽高比不变、不留空白，推文整体变矮） |
| `Alt+X` 双向开关 | 通过（关闭后两栏与图片原样回来，再按全部还原；发帖框标记会重打，说明记账清理正确） |
| 无限滚动 | 通过（滚到底继续追加卡片） |

顺带确认（非验收对象）：推文详情页与个人主页同样生效，头部、简介、时间线都在。

一处与脚本无关的现象：链接预览卡片的配图显示为占位灰块，控制台是 `ERR_BLOCKED_BY_CLIENT`，来自本机广告拦截。
