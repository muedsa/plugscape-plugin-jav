/** 测试使用的站点风格页面，只保留插件用到的结构；作品与站点信息都是虚构的示例数据。 */

const CDN = "https://icdn.example/img2";
/** 页面里的站点自身链接使用示例域名，避免把真实域名写进仓库。 */
const SITE_HOST = "https://site.example";

/**
 * 播放器参数里的剧集 JSON，转义方式与站点页面一致：
 * 引号写成 `\u0022`，斜杠写成 `\\\/`（HTML 属性里经过两层转义）。
 */
const SINGLE_EPISODE_JSON = String.raw`[{\u0022number\u0022:1,\u0022name\u0022:\u00221\u0022,\u0022url\u0022:\u0022https:\\\/\\\/media.example\\\/e\\\/FAKE01?poster=https%3A%2F%2Ficdn.example%2Fposter.jpg\u0022}]`;

/** 分两段的作品。 */
const MULTI_EPISODE_JSON = String.raw`[{\u0022number\u0022:1,\u0022name\u0022:\u0022前篇\u0022,\u0022url\u0022:\u0022https:\\\/\\\/media.example\\\/e\\\/PART1?poster=https%3A%2F%2Ficdn.example%2Fp1.jpg\u0022},{\u0022number\u0022:2,\u0022name\u0022:\u0022后篇\u0022,\u0022url\u0022:\u0022https:\\\/\\\/media.example\\\/e\\\/PART2?poster=https%3A%2F%2Ficdn.example%2Fp2.jpg\u0022}]`;

/** 站点播放器参数：`player(JSON.parse('...'), 作品编号, 作品代号, 推荐接口, 会话标识)`。 */
function playerXData(episodesJson: string): string {
  return `player(JSON.parse('${episodesJson}'), 1000001, 'demo-003', 'https://rec.example', '00000000-0000-4000-8000-000000000000')`;
}

/** 列表卡片。`title` 使用站点的「代号 — 作品名」写法。 */
function card(
  code: string,
  title: string,
  cover = `${CDN}/s360/${code}/cover.jpg`,
): string {
  return `
    <div class="card" x-data="save({ type: 'title', id: 1000001, saved: false })">
      <div class="card__poster" x-data="preview" data-preview="${CDN}/preview/${code}/preview.png">
        <a class="card__cover" href="/cn/v/${code}">
          <img class="card__img" src="${cover}" alt="" loading="lazy">
          <div class="card__shade"></div>
          <span class="card__dur">2:06:08</span>
        </a>
        <button type="button" class="card__save" aria-label="保存"><svg class="card__save-add"></svg></button>
      </div>
      <div class="card__body">
        <h3 class="card__title"><a class="card__link" href="/cn/v/${code}">${title}</a></h3>
        <div class="card__meta"><span>18 分钟 48 秒前</span></div>
      </div>
    </div>`;
}

/** 由脚本渲染的推荐卡片：链接与图片都在 `:href` / `:src` 里，插件应忽略。 */
function scriptCard(): string {
  return `
    <div class="card" x-data="save({ type: 'title', code: item.code })">
      <div class="card__poster" x-data="preview" :data-preview="item.preview">
        <a class="card__cover" :href="item.url">
          <img class="card__img" :src="item.cover" alt="" loading="lazy">
        </a>
      </div>
      <div class="card__body">
        <h3 class="card__title"><a class="card__link" :href="item.url" x-text="item.label"></a></h3>
      </div>
    </div>`;
}

/** 首页精选轮播中的一张。 */
function slide(code: string, title: string): string {
  return `
    <div class="swiper-slide">
      <div class="featured" x-data="save({ type: 'title', id: 1000002 })">
        <div class="featured__poster">
          <img class="featured__img" src="${CDN}/s500/${code}/cover.jpg" alt="">
          <span class="featured__dur">2:00:26</span>
          <div class="featured__shade"></div>
        </div>
        <a class="card__link featured__link" href="/cn/v/${code}">
          <h2 class="featured__title">${title}</h2>
        </a>
      </div>
    </div>`;
}

/** 带标题的网格栏目。 */
function section(title: string, cards: string): string {
  return `
    <section class="section">
      <div class="section__head">
        <h2 class="section__title"><i></i>${title}</h2>
        <a class="section__all" href="/cn/new">查看全部 →</a>
      </div>
      <div class="grid">${cards}</div>
    </section>`;
}

export const HOME_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>示例站点 - 在线视频</title></head>
<body>
<div class="app">
<main class="feed">
  <div class="wrap">
    <section class="section">
      <div class="featured-swiper swiper">
        <div class="swiper-wrapper">
          ${slide("abcd-001", "ABCD-001")}
          ${slide("wxyz-002", "WXYZ-002")}
        </div>
      </div>
    </section>
    <section class="rec section">
      <div class="grid rec__grid">${scriptCard()}${scriptCard()}</div>
    </section>
    ${section(
      "新发布",
      card("demo-003", "DEMO-003 — 作品甲") +
        card("test-004", "TEST-004 — 作品乙"),
    )}
    ${section(
      "最近添加",
      card("demo-003", "DEMO-003 — 作品甲") +
        card("demo-003", "DEMO-003 — 作品甲") +
        card("sample-005", "SAMPLE-005"),
    )}
  </div>
</main>
</div>
</body>
</html>`;

/** 首页区块不在 `.wrap` 容器里，用来验证回退查询。 */
export const HOME_FALLBACK_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>示例站点</title></head>
<body>
<main class="feed">
  ${section("新发布", card("demo-003", "DEMO-003 — 作品甲"))}
</main>
</body>
</html>`;

/** 目录页：卡片与「下一页」链接。 */
export const CATALOG_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>全部作品 - 示例站点</title></head>
<body>
<div class="app">
<main class="feed">
  <div class="grid">
    ${card("test-004", "TEST-004 — 作品乙")}
    ${card("sample-005", "SAMPLE-005 — 作品丙")}
  </div>
  <div class="pager">
    <span class="pager__nav is-disabled" aria-disabled="true">‹</span>
    <span class="pager__pages">
      <a class="is-on" aria-current="page">1</a>
      <a href="${SITE_HOST}/cn/all?page=2">2</a>
    </span>
    <a class="pager__nav" href="${SITE_HOST}/cn/all?page=2" rel="next" aria-label="下一页">›</a>
  </div>
</main>
</div>
</body>
</html>`;

/** 目录末页：没有 `rel="next"` 链接。 */
export const CATALOG_LAST_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>全部作品 - 示例站点</title></head>
<body>
<div class="app">
<main class="feed">
  <div class="grid">${card("demo-003", "DEMO-003 — 作品甲")}</div>
  <div class="pager">
    <a class="pager__nav" href="${SITE_HOST}/cn/all?page=4" rel="prev">‹</a>
    <span class="pager__nav is-disabled" aria-disabled="true">›</span>
  </div>
</main>
</div>
</body>
</html>`;

/** 搜索页。 */
export const SEARCH_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>搜索 123 - 示例站点</title></head>
<body>
<div class="app">
<main class="feed">
  <div class="grid">
    ${card("sample-005", "SAMPLE-005 — 作品丙")}
    ${card("abcd-001", "ABCD-001 — 作品丁")}
  </div>
</main>
</div>
</body>
</html>`;

/** 搜索页结构变化：卡片不在 `.grid` 容器里。 */
export const SEARCH_FALLBACK_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>搜索 123 - 示例站点</title></head>
<body>
<main class="feed">
  ${card("sample-005", "SAMPLE-005 — 作品丙")}
</main>
</body>
</html>`;

export interface DetailOptions {
  /** 覆盖播放器容器的 `style`；传空字符串表示没有背景图。 */
  posterStyle?: string;
  /** 覆盖播放器参数里的剧集 JSON，用于验证解析失败等分支。 */
  episodesJson?: string;
}

/** 详情页。 */
export function detailHtml(options: DetailOptions = {}): string {
  const style =
    options.posterStyle === undefined
      ? `style="background-image:url('${CDN}/s500/demo-003/cover.jpg?0123abcd')"`
      : options.posterStyle
        ? `style="${options.posterStyle}"`
        : "";
  const xData = playerXData(options.episodesJson ?? SINGLE_EPISODE_JSON);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>DEMO-003 — 作品甲 - 示例站点</title></head>
<body>
<div class="app">
<main class="feed">
  <div class="wrap watch">
    <div class="watch-layout">
      <div class="watch-main">
        <div class="watch__main" x-data="${xData}">
          <div class="player" ${style}>
            <template x-if="episodes.length">
              <iframe class="player__frame" :src="currentEpisode?.url" allowfullscreen></iframe>
            </template>
          </div>
          <div class="watch__head">
            <div class="watch__headinfo">
              <h1 class="watch__title">DEMO-003 — 作品甲</h1>
              <div class="watch__meta watch__meta--stats"><span class="watch__metaitem">8 分钟 16 秒前</span></div>
            </div>
          </div>
          <section class="watch__block">
            <h2 class="watch__bhead">详情</h2>
            <dl class="watch__info">
              <div class="watch__info-row"><dt>代码</dt><dd>DEMO-003</dd></div>
              <div class="watch__info-row"><dt>类型</dt><dd><a href="/cn/category">普通</a></dd></div>
              <div class="watch__info-row"><dt>演员</dt><dd class="chips"><a class="chip" href="/cn/actors/demo-actor">演员甲</a></dd></div>
            </dl>
          </section>
          <section class="rec section" x-data="recommendation({ scenario: 'watch-similar' })">
            <div class="grid rec__grid">${scriptCard()}</div>
          </section>
        </div>
      </div>
      <aside class="watch-side">
        <h2 class="watch-side__title">相关视频</h2>
        <ul class="watch-side__list">
          <li>
            <a class="vside" href="/cn/v/sample-006">
              <span class="vside__thumb" style="background-image:url('${CDN}/s360/sample-006/cover.jpg')">
                <span class="vside__dur">4:00:57</span>
              </span>
              <span class="vside__body">
                <span class="vside__title">SAMPLE-006 — 作品戊</span>
                <span class="vside__meta"><span>1 个月前</span></span>
              </span>
            </a>
          </li>
          <li>
            <a class="vside" href="/cn/actors/demo-actor">
              <span class="vside__thumb" style="background-image:url('${CDN}/s360/actor/cover.jpg')"></span>
              <span class="vside__body"><span class="vside__title">演员甲</span></span>
            </a>
          </li>
        </ul>
      </aside>
    </div>
  </div>
</main>
</div>
</body>
</html>`;
}

export const DETAIL_HTML = detailHtml();

/** 播放器容器没有背景图，封面应退回播放器参数中的 `poster`。 */
export const DETAIL_WITHOUT_POSTER_HTML = detailHtml({ posterStyle: "" });

/** 分两段的作品，用于验证多剧集与按集取流。 */
export const DETAIL_MULTI_HTML = detailHtml({
  episodesJson: MULTI_EPISODE_JSON,
});

/** 播放器参数不是有效 JSON，详情页仍应返回一个占位剧集。 */
export const DETAIL_BROKEN_PLAYER_HTML = detailHtml({
  episodesJson: "[不是 JSON",
});

/** 缺少播放器区，插件应报告解析失败。 */
export const DETAIL_BROKEN_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><title>示例站点</title></head>
<body>
<main class="feed"><div class="wrap watch"><div class="watch-layout"></div></div></main>
</body>
</html>`;
