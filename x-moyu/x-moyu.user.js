// ==UserScript==
// @name         X.com 摸鱼阅读模式（去社交化）
// @namespace    local.x-moyu
// @version      1.3.0
// @description  把 x.com / twitter.com 压成纯内容阅读器：隐藏左右两栏与各种浮层、推广、升级引导、发帖框、认证徽章与关注按钮，信息流居中加宽、图片缩放；阅读／互动／原站三档循环切换，互动档可以正常发评论。
// @author       whengu
// @homepageURL  https://github.com/whengu/userscripts/tree/main/x-moyu
// @supportURL   https://github.com/whengu/userscripts/issues
// @downloadURL  https://raw.githubusercontent.com/whengu/userscripts/main/x-moyu/x-moyu.user.js
// @updateURL    https://raw.githubusercontent.com/whengu/userscripts/main/x-moyu/x-moyu.user.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @noframes
// @grant        none
// ==/UserScript==

/*
 * 设计要点（改之前先读）
 * 1. X 是虚拟列表 + React 复用节点：所有能声明式的规则一律走 CSS，JS 只做
 *    「文本判定 + 定位容器 + 模式切换 + 隐身」，并且每次扫描都重新求值，不给节点打永久标记，
 *    否则节点被复用后会出现「普通推文被永久隐藏」的误杀。
 * 2. data-testid 是 X 的内部实现，随时可能改名。所有选择器失配都只会让某一条规则不生效，
 *    不会白屏。重取选择器的方法见同目录 DESIGN.md 的「取证方式」一节。
 * 3. aria-label 随界面语言变化，不作为默认依据（Grok 例外：品牌名在各语言里都出现）。
 * 4. 作用域铁律：凡是「信息流内部」的规则，一律用 inFeed() 加 primaryColumn 前缀。
 *    发帖与评论弹窗挂在 #layers 下，输入框、图片/GIF/投票/定位按钮的 testid 跟首页发帖框
 *    **同名**（只有发送按钮不同：首页是 tweetButtonInline，弹窗是 tweetButton）。
 *    不限定作用域就会把评论弹窗掏成一个打不了字的空框——这个坑踩过，别再踩。
 * 5. 模式（档位）是配置块之间的差异，不是散开关：只读 CONFIG.modes 的键决定循环顺序。
 */

(function () {
  'use strict';

  // ======================= 配置：只改这里 =======================
  const CONFIG = {
    // ---- 模式 ----
    // 'read' 纯净阅读 / 'interact' 能评论 / 'off' 完全不注入（等于原站）。
    // 右下角按钮和快捷键都按 modes 的书写顺序循环；刷新页面回到这里写的默认值（不记忆）。
    mode: 'read',

    // 每个模式只写与下面默认值的差异，没写的项所有模式共用。想加一档就再加一个块，
    // 它自动进循环，顺序就是这里的书写顺序。
    modes: {
      read: { label: '阅读' },
      interact: {
        label: '互动',
        // 放开「回复」按钮：点它弹出评论窗口，弹窗在 #layers 下，不受本页任何规则影响
        keepActions: ['reply', 'like', 'bookmark'],
      },
    },

    // ---- 布局 ----
    hideLeftNav: true,        // 左栏：主页/探索/通知/私信/发帖/头像菜单
    hideRightPanel: true,     // 右栏：搜索框、趋势、推荐关注、相关用户（想搜索切到 off 档）
    hideBottomBar: true,      // 窄屏底部导航
    hideDrawers: true,        // 右下角 Grok 抽屉、私信抽屉
    hidePaywallScrim: true,   // Premium 全屏遮罩（付费墙拦截层）
    widenFeed: true,          // 放开信息流宽度（隐藏两栏后不放开的话，信息流仍被钉在原来的固定容器里偏左）
    contentWidth: '760px',    // 信息流最大宽度，如 '680px' / '900px' / 'min(900px, 92vw)'
    centerColumn: true,       // 信息流水平居中

    // ---- 去社交化 ----
    hideAds: true,            // 推广卡片（依据 placementTracking 容器 + 「广告/推广/Promoted」标签文本）
    hideUpsell: true,         // 开启推送通知、Premium 升级等引导卡片
    hideComposer: true,       // 信息流顶部的发帖框（评论不受影响：弹窗是 #layers 下的另一套节点）
    hideActionRow: true,      // 互动栏：整条按 keepActions 过滤，列表为空就整条收掉
    keepActions: ['like', 'bookmark'], // 保留哪些动作：reply 回复 / retweet 转帖 / like 喜欢 / views 浏览量 / bookmark 书签 / share 分享
    hideGrok: true,           // 每张推文上的 Grok 悬浮按钮
    hideAvatars: true,        // 头像（连同头像槽一起收，避免留缩进）
    hideVerifiedBadges: true, // 认证小蓝标
    hideFollowButtons: true,  // 关注 / 取关 / 私信按钮、主页「更多」菜单
    hideProfileStats: false,  // 个人主页的「正在关注 / 关注者」数字
    hideTranslateButtons: true, // 「显示原文 / 关于自动翻译」按钮（推文被自动翻译时出现）
    mediaScale: 0.6,          // 推文图片/视频整体缩放倍数（1 = 不缩；0.5~0.8 之间自行取舍）

    // ---- 阅读体验 ----
    tweetFontSizePx: 0,       // 正文字号（px），0 = 保持 X 默认；想要更像文档可写 17
    tweetLineHeight: 0,       // 正文行高，0 = 默认；如 1.7

    // ---- 隐身（默认全关，按需打开）----
    stealthTitle: '',         // 固定标签页标题，例如 '项目文档 · Confluence'；'' = 不改
    stealthFavicon: false,    // true = 换成中性灰文档图标
    grayscale: false,         // true = 整站灰度，远看不像社交软件

    // ---- 切换入口 ----
    toggleButton: true,       // 右下角小按钮，点一下切到下一档
    toggleHotkey: 'alt+x',    // 同上。X 自带快捷键是裸键，带修饰键不冲突
    debug: false,
  };
  // =============================================================

  const STYLE_ID = 'x-moyu-style';
  const HIDDEN_CLS = 'x-moyu-hidden';
  const MEDIA_CLS = 'x-moyu-media';

  // 在线更新靠 @version 比对，但装完之后没人看得见自己跑的是哪一版。
  // @grant none 只关掉 GM_* 函数，GM_info 仍然可用（篡改猴官方文档），版本号从那里读，
  // 避免在代码里再抄一份造成漂移；读不到时退回 dev，只影响提示文字。
  const VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || 'dev';

  const SEL = {
    main: 'main[role="main"]',
    primary: '[data-testid="primaryColumn"]',
    leftNav: 'header[role="banner"]',
    rightCol: '[data-testid="sidebarColumn"]',
    bottomBar: '[data-testid="BottomBar"]',
    cell: '[data-testid="cellInnerDiv"]',
    tweetText: '[data-testid="tweetText"]',
    avatar: '[data-testid="Tweet-User-Avatar"]',
    verified: '[data-testid="icon-verified"]',
    actionRow: 'article [role="group"]',
    inlinePrompt: '[data-testid="inlinePrompt"]',
    placement: '[data-testid="placementTracking"]',
    // 媒体块的种子节点：图片/视频都挂在 tweetPhoto 下（视频也有封面），video 兜底
    photo: '[data-testid="tweetPhoto"]',
  };

  // 见设计要点 4：信息流内部的规则一律带这个前缀，弹窗（#layers）不受影响
  const inFeed = (s) => `${SEL.primary} ${s}`;

  // 互动栏里各个动作的定位方式（实测 reply/retweet/like/bookmark 有稳定 testid，
  // 浏览量是一个指向 /analytics 的链接，分享按钮只有本地化 aria-label）
  const ACTION_SELECTOR = {
    reply: '[data-testid="reply"]',
    retweet: '[data-testid="retweet"]',
    like: '[data-testid="like"]',
    views: 'a[href$="/analytics"]',
    bookmark: '[data-testid="bookmark"]',
    share: 'button[aria-label*="分享"], button[aria-label*="Share"]',
  };

  const log = (...a) => { if (CONFIG.debug) console.log('[x-moyu]', ...a); };

  // ---------- 模式 ----------
  const MODES = (CONFIG.modes && typeof CONFIG.modes === 'object') ? CONFIG.modes : {};
  const MODE_ORDER = Object.keys(MODES).concat('off');

  function resolve(m) {
    if (m === 'off') return null; // off：不产出任何规则，页面完全交给 X
    return Object.assign({}, CONFIG, MODES[m] || {});
  }

  let mode = MODE_ORDER.includes(CONFIG.mode) ? CONFIG.mode : MODE_ORDER[0];
  let ACTIVE = resolve(mode); // 当前生效配置；off 档为 null

  function modeLabel(m) {
    if (m === 'off') return '已关闭';
    return (MODES[m] && MODES[m].label) || m;
  }

  // ---------- CSS ----------
  function normalizeWidth(v) {
    if (typeof v === 'number') return v + 'px';
    const s = String(v || '').trim();
    return /^\d+(\.\d+)?$/.test(s) ? s + 'px' : (s || '760px');
  }

  function buildCss(c) {
    const out = [];
    const hide = (...sels) => { if (sels.length) out.push(sels.join(',\n') + '{display:none!important}'); };

    // 浮层与两栏（这些在信息流之外，本来就该全局生效）
    if (c.hideLeftNav) hide(SEL.leftNav);
    if (c.hideRightPanel) hide(SEL.rightCol);
    if (c.hideBottomBar) hide(SEL.bottomBar);
    if (c.hideDrawers) hide('#layers [data-testid="GrokDrawer"]', '#layers [data-testid="chat-drawer-root"]', '[data-testid="chat-drawer-main"]');
    if (c.hidePaywallScrim) hide('[data-testid="paywallScrim"]');

    // 信息流宽度：main → 三层固定宽度 wrapper → primaryColumn → 内部时间线流
    // 说明：只放开前三层的话，primaryColumn 变宽了但里面的时间线流仍被它自己的
    // max-width 钉住（实测 article 还是 600 宽），所以要连内部这层一起放开。
    if (c.widenFeed) {
      out.push(`${SEL.main}{width:100%!important;max-width:none!important;margin:0!important}`);
      out.push([
        `${SEL.main} > div`,
        `${SEL.main} > div > div`,
        `${SEL.main} > div > div > div`,
      ].join(',\n') + '{width:100%!important;max-width:none!important}');
      out.push(
        `${SEL.primary}{width:100%!important;max-width:${normalizeWidth(c.contentWidth)}!important` +
        (c.centerColumn ? ';margin-left:auto!important;margin-right:auto!important' : '') + '}'
      );
      out.push(`${SEL.primary} > div > div{width:100%!important;max-width:none!important}`);
    }

    // 以下全部限定在信息流列内（inFeed），弹窗里同名的输入框、工具栏、头像不受牵连

    // 卡片级清理（:has 需 Chrome/Edge 105+、Firefox 121+、Safari 15.4+）
    if (c.hideUpsell) hide(`${inFeed(SEL.cell)}:has(${SEL.inlinePrompt})`, inFeed(SEL.inlinePrompt), '[data-testid="premium-signup-tab"]');
    if (c.hideAds) hide(`${inFeed(SEL.cell)}:has(${SEL.placement})`);

    // 发帖框：CSS 先把里面可见的零件拆掉（兜底：万一 JS 判定失败也不至于留一整个框），
    // 整块的塌陷交给 scanComposer()（实测只拆零件会留下一条空带）。
    if (c.hideComposer) {
      hide(
        inFeed('[data-testid^="tweetTextarea_"]'),
        inFeed('[data-testid="tweetButtonInline"]'),
        inFeed('[data-testid="fileInput"]'),
        inFeed('[data-testid="geoButton"]'),
        inFeed('[data-testid="gifSearchButton"]'),
        inFeed('[data-testid="createPollButton"]'),
        inFeed('[data-testid="emojiButton"]')
      );
    }

    // 互动栏
    const row = inFeed(SEL.actionRow);
    if (c.hideActionRow) {
      const keep = (Array.isArray(c.keepActions) ? c.keepActions : [])
        .map((k) => String(k).trim().toLowerCase())
        .filter((k) => ACTION_SELECTOR[k]);
      if (keep.length) {
        // 实测：互动栏是 flex + space-between，只留两三个动作会被拉到两端，所以改成左对齐
        out.push(`${row}{justify-content:flex-start!important}`);
        hide(`${row} > div`);
        keep.forEach((k) => out.push(
          `${row} > div:has(${ACTION_SELECTOR[k]}){display:flex!important;margin-right:14px!important}`
        ));
      } else {
        hide(row);
      }
    }

    if (c.hideGrok) hide(inFeed('button[aria-label*="Grok"]'));
    if (c.hideAvatars) hide(inFeed(SEL.avatar), inFeed(`div:has(> ${SEL.avatar})`));
    if (c.hideVerifiedBadges) hide(inFeed(SEL.verified));
    if (c.hideFollowButtons) hide(inFeed('[data-testid$="-follow"]'), inFeed('[data-testid="userActions"]'), inFeed('[data-testid="sendDMFromProfile"]'));
    if (c.hideTranslateButtons) hide(inFeed('button[aria-label*="原文"]'), inFeed('button[aria-label*="翻译"]'));
    if (c.hideProfileStats) hide(inFeed('a[href$="/following"]'), inFeed('a[href$="/followers"]'));

    // 媒体缩放：不要对图片或 tweetPhoto 本身下手——实测它们是「撑满可用宽度 + 内联
    // padding-bottom:X% 撑比例」的结构，给它们加 zoom / max-width 会出现「宽度缩了、
    // 高度不变」的压扁（实测 zoom 还被百分比解析抵消，等于没生效）。
    // 正确做法：JS 给「只包含媒体的最外层容器」打 class，这里给它限宽；
    // 因为高度是 padding-bottom 百分比撑出来的，限宽后整块按比例一起缩，不留空白。
    const scale = Number(c.mediaScale);
    if (scale > 0 && scale < 1) {
      out.push(`${SEL.primary} .${MEDIA_CLS}{max-width:calc(100% * ${scale})!important}`);
    }

    // 阅读体验
    if (c.tweetFontSizePx > 0) out.push(`${inFeed(SEL.tweetText)}{font-size:${c.tweetFontSizePx}px!important}`);
    if (c.tweetLineHeight > 0) out.push(`${inFeed(SEL.tweetText)}{line-height:${c.tweetLineHeight}!important}`);
    if (c.grayscale) out.push('html{filter:grayscale(1)!important}');

    out.push(`.${HIDDEN_CLS}{display:none!important}`);
    return out.join('\n');
  }

  let styleEl = null;

  function ensureStyle() {
    const existing = document.getElementById(STYLE_ID);
    if (existing) { styleEl = existing; return; }
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = ACTIVE ? buildCss(ACTIVE) : '';
    (document.head || document.documentElement).appendChild(el);
    styleEl = el;
    log('style injected,', el.textContent.split('\n').length, 'lines');
  }

  // ---------- 推广卡片文本判定（CSS 表达不了的部分）----------
  // 规则：卡片里存在「文本恰好是广告标签」的叶子节点，且它不在正文 / 用户名 / 链接 / 卡片内。
  // 用精确匹配而不是包含匹配，避免误伤正文里恰好提到「广告」的普通推文。
  const AD_LABEL = /^(广告|推广|促销|Promoted|Ad|Advertisement)$/i;

  function findAdLabel(cell) {
    const nodes = cell.querySelectorAll('span, div');
    for (const el of nodes) {
      if (el.childElementCount !== 0) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 12) continue; // 广告标签都是短词，先廉价过滤
      if (!AD_LABEL.test(txt)) continue;
      if (el.closest(SEL.tweetText)) continue;
      if (el.closest('[data-testid="User-Name"]')) continue;
      if (el.closest('a')) continue;
      if (el.closest('[data-testid^="card."]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // 模板里未渲染的节点
      return el;
    }
    return null;
  }

  function scanCells(root) {
    const on = !!(ACTIVE && ACTIVE.hideAds);
    const scope = root && root.querySelectorAll ? root : document;
    const cells = scope.querySelectorAll(SEL.cell);
    if (!cells.length) return;
    let changed = 0;
    for (const cell of cells) {
      const isAd = on && !!findAdLabel(cell);
      if (isAd && !cell.classList.contains(HIDDEN_CLS)) { cell.classList.add(HIDDEN_CLS); changed++; }
      else if (!isAd && cell.classList.contains(HIDDEN_CLS)) { cell.classList.remove(HIDDEN_CLS); changed++; } // 节点被复用：必须撤销
    }
    if (changed) log('ad scan:', cells.length, 'cells,', changed, 'toggled');
  }

  // ---------- 发帖框：整块塌陷 ----------
  // 发帖框的容器没有任何稳定标识（实测连上 9 层都是无名 div），但「输入框」和「发帖按钮」
  // 有稳定 testid，取二者最近公共祖先即为发帖框；并用两道保险防止误伤信息流：
  // 容器高度超限或容器里含推文，就不动手。
  // 查询必须限定在信息流列内：评论弹窗里的输入框同名，误抓会把弹窗判定成发帖框。
  const composerMarks = new Set();

  function commonAncestor(a, b) {
    const up = new Set();
    for (let e = a; e; e = e.parentElement) up.add(e);
    for (let e = b; e; e = e.parentElement) if (up.has(e)) return e;
    return null;
  }

  function scanComposer() {
    const on = !!(ACTIVE && ACTIVE.hideComposer);
    for (const el of [...composerMarks]) {
      if (!on || !el.isConnected) { el.classList.remove(HIDDEN_CLS); composerMarks.delete(el); }
    }
    if (!on) return;
    const field = document.querySelector(inFeed('[data-testid^="tweetTextarea_"]'));
    const btn = document.querySelector(inFeed('[data-testid="tweetButtonInline"]'));
    if (!field || !btn) return;
    const box = commonAncestor(field, btn);
    if (!box || composerMarks.has(box)) return;
    const h = box.getBoundingClientRect().height;
    if (h > 400) { log('composer 容器高度异常，跳过', h); return; }
    if (box.querySelector('article, ' + SEL.cell)) { log('composer 容器内含推文，跳过'); return; }
    box.classList.add(HIDDEN_CLS);
    composerMarks.add(box);
    log('composer hidden, h=' + Math.round(h));
  }

  // ---------- 媒体块：给「只含媒体的最外层容器」限宽 ----------
  function mediaBlockOf(seed) {
    let el = seed;
    // 向上爬，直到父容器里出现正文（说明再往上就不是纯媒体块了）或到达卡片所在的 article
    while (
      el.parentElement &&
      el.parentElement.tagName !== 'ARTICLE' &&
      !el.parentElement.querySelector(SEL.tweetText)
    ) {
      el = el.parentElement;
    }
    if (!el.parentElement || el.parentElement.tagName === 'ARTICLE') return null; // 爬到顶了，判定不可信
    if (el.querySelector(SEL.tweetText)) return null; // 含正文的容器一律不动，防止把整条推文限宽
    const r = el.getBoundingClientRect();
    if (r.width < 60 || r.height < 40) return null;   // 太小的一定不是媒体块（例如头像条、卡片缩略图）
    return el;
  }

  function scanMedia() {
    const scale = ACTIVE ? Number(ACTIVE.mediaScale) : 0;
    const on = scale > 0 && scale < 1;
    const marked = document.querySelectorAll('.' + MEDIA_CLS);
    if (!on) { marked.forEach((el) => el.classList.remove(MEDIA_CLS)); return; }
    const next = new Set();
    document.querySelectorAll(`${SEL.primary} ${SEL.photo}, ${SEL.primary} article video`).forEach((seed) => {
      const block = mediaBlockOf(seed);
      if (block) next.add(block);
    });
    marked.forEach((el) => { if (!next.has(el)) el.classList.remove(MEDIA_CLS); });
    next.forEach((el) => el.classList.add(MEDIA_CLS));
    if (next.size) log('media blocks:', next.size);
  }

  // ---------- 隐身：标题 / favicon ----------
  let keepTitle = false;
  function enforceTitle() {
    if (!keepTitle || !ACTIVE) return;
    if (document.title !== CONFIG.stealthTitle) document.title = CONFIG.stealthTitle;
  }

  const NEUTRAL_FAVICON =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
      '<rect width="32" height="32" rx="4" fill="#5f6b7a"/>' +
      '<rect x="8" y="8" width="16" height="2.5" rx="1.25" fill="#fff" opacity=".85"/>' +
      '<rect x="8" y="14" width="16" height="2.5" rx="1.25" fill="#fff" opacity=".6"/>' +
      '<rect x="8" y="20" width="10" height="2.5" rx="1.25" fill="#fff" opacity=".45"/></svg>'
    );

  function enforceFavicon() {
    if (!CONFIG.stealthFavicon || !ACTIVE) return;
    const links = [...document.querySelectorAll('link[rel~="icon"]')];
    // 只有当前已经不是我们的图标时才动手：head 变化的观察会由这次替换自身触发，
    // 不加这个闸门就是无限循环替换。
    if (links.length === 1 && links[0].href === NEUTRAL_FAVICON) return;
    links.forEach((l) => l.remove());
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.href = NEUTRAL_FAVICON;
    (document.head || document.documentElement).appendChild(link);
    log('favicon replaced');
  }

  // ---------- 模式切换 ----------
  let toggleEl = null;

  function clearMarks() {
    document.querySelectorAll('.' + HIDDEN_CLS).forEach((el) => el.classList.remove(HIDDEN_CLS));
    document.querySelectorAll('.' + MEDIA_CLS).forEach((el) => el.classList.remove(MEDIA_CLS));
    composerMarks.clear(); // 记账必须一起清，否则再开启时 scanComposer 以为已经处理过而不再打标记
  }

  function syncToggle() {
    if (!toggleEl) return;
    toggleEl.textContent = '🐟 ' + modeLabel(mode);
    toggleEl.title = `X 阅读模式 v${VERSION}｜当前：${modeLabel(mode)}｜点击或 ${CONFIG.toggleHotkey || '快捷键'} 切下一档`;
    toggleEl.style.opacity = ACTIVE ? '.4' : '.75';
  }

  function applyMode(next) {
    if (!MODE_ORDER.includes(next)) return;
    mode = next;
    ACTIVE = resolve(mode);
    ensureStyle();
    if (styleEl) {
      if (ACTIVE) { styleEl.textContent = buildCss(ACTIVE); styleEl.disabled = false; }
      else { clearMarks(); styleEl.textContent = ''; styleEl.disabled = true; }
    }
    if (ACTIVE) scheduleScan(0);
    syncToggle();
    log('mode =', mode);
  }

  function cycleMode() {
    const i = Math.max(0, MODE_ORDER.indexOf(mode));
    applyMode(MODE_ORDER[(i + 1) % MODE_ORDER.length]);
  }

  function mountToggle() {
    if (!CONFIG.toggleButton || toggleEl || !document.body) return;
    const b = document.createElement('button');
    b.type = 'button';
    // 样式全部走内联：注入的样式表被切到 off 档时会整张清空，按钮不能变成裸文本
    Object.assign(b.style, {
      position: 'fixed', right: '14px', bottom: '14px', zIndex: '2147483647',
      padding: '4px 10px', fontSize: '12px', lineHeight: '1.4', borderRadius: '999px',
      border: '1px solid rgba(128,128,128,.45)', background: 'rgba(128,128,128,.12)',
      color: 'rgba(128,128,128,.75)', cursor: 'pointer',
      fontFamily: 'system-ui, sans-serif', boxShadow: 'none',
    });
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cycleMode(); });
    document.body.appendChild(b);
    toggleEl = b;
    syncToggle();
  }

  function matchHotkey(ev) {
    const spec = String(CONFIG.toggleHotkey || '').toLowerCase().trim();
    if (!spec) return false;
    const parts = spec.split('+').filter(Boolean);
    const key = parts.pop();
    if (!key) return false;
    const need = { ctrl: parts.includes('ctrl'), alt: parts.includes('alt'), shift: parts.includes('shift'), meta: parts.includes('meta') };
    const got = { ctrl: ev.ctrlKey, alt: ev.altKey, shift: ev.shiftKey, meta: ev.metaKey };
    for (const k of Object.keys(need)) if (need[k] !== got[k]) return false;
    return String(ev.key || '').toLowerCase() === key;
  }

  function isTypingTarget(el) {
    if (!el || !el.tagName) return false;
    const t = el.tagName;
    return t === 'INPUT' || t === 'TEXTAREA' || el.isContentEditable;
  }

  // ---------- 调度 ----------
  let scanTimer = 0;
  function scheduleScan(delay) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      if (!ACTIVE) return;
      scanCells(document);
      scanComposer();
      scanMedia();
    }, delay === undefined ? 200 : delay);
  }

  function startObserver() {
    const mo = new MutationObserver((muts) => {
      let domChanged = false, headChanged = false;
      for (const m of muts) {
        if (m.target === document.head || m.target === document.documentElement || m.target === document) headChanged = true;
        for (const n of m.addedNodes) {
          if (n.nodeType === 1) { domChanged = true; break; }
        }
        if (domChanged) break;
      }
      if (headChanged) {
        ensureStyle();
        // X 不会动我们的样式表；这里只兜住「样式表被换掉后 off 档标记残留」这一种情况
        if (styleEl) styleEl.disabled = !ACTIVE;
        enforceFavicon();
        enforceTitle();
      }
      if (domChanged) scheduleScan(200);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

    if (CONFIG.stealthTitle) {
      keepTitle = true;
      // X 靠改 <title> 文本更新标题，轮询比观察字符更省事，1s 足够糊弄一眼扫过
      setInterval(enforceTitle, 1000);
    }
  }

  // ---------- 入口 ----------
  function boot() {
    log('v' + VERSION + ' 启动，档位 ' + mode);
    applyMode(mode);
    if (document.body) mountToggle();
    else document.addEventListener('DOMContentLoaded', mountToggle, { once: true });
    startObserver();
    enforceFavicon();
    enforceTitle();

    window.addEventListener('keydown', (ev) => {
      if (ev.defaultPrevented) return;
      if (isTypingTarget(ev.target)) return;
      if (!matchHotkey(ev)) return;
      ev.preventDefault();
      cycleMode();
    }, true);

    // SPA 路由切换后时间线整片重建，重扫一次
    let lastHref = location.href;
    setInterval(() => {
      if (location.href !== lastHref) { lastHref = location.href; scheduleScan(300); }
    }, 800);
  }

  boot();
})();
