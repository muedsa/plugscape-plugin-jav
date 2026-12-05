/**
 * 站点常量。
 *
 * 站点域名属于内容敏感信息，仓库里只保留编码文本：
 * `DECODE(...)` 由 `scripts/decode.mjs` 的 esbuild 插件在打包时换成明文，
 * 所以构建产物可直接运行，源码与注释里都不会出现站点地址。
 */

/** 站点根地址。 */
export const SITE_URL = DECODE("aHR0cHM6Ly8xMjNhdi5jb20=");

/** 站点中文目录。作品详情地址位于 `${LANG_PATH}v/<代号>`。 */
export const LANG_PATH = "/cn/";

/** 作品详情地址前缀，卡片 ID 与详情页地址都用它拼接。 */
export const VIDEO_PATH_PREFIX = `${LANG_PATH}v/`;

/**
 * 封面宽高比。站点封面图实际尺寸是 500×336（列表位图为 360×242，同为约 3:2），
 * 原插件写死的 240×180 与图片比例不符，这里按真实比例交给宿主排版。
 */
export const CARD_ASPECT = 500 / 336;

export const CHROME_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36";

export const SEC_CH_UA =
  '"Chromium";v="118", "Google Chrome";v="118", "Not?A_Brand";v="99"';

/** 单次网络请求上限。宿主默认调用时限 30 秒，用户还可以调高。 */
export const REQUEST_TIMEOUT_MS = 20_000;
