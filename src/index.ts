import { defineSource } from "@plugscape/sdk";
import { catalog, catalogConfig } from "./catalog.ts";
import { LANG_PATH, SITE_URL } from "./consts.ts";
import { getDetail } from "./detail.ts";
import { home } from "./home.ts";
import { logInfo } from "./logger.ts";
import { resolvePlay } from "./play.ts";
import { search } from "./search.ts";

/**
 * 插件入口：连接宿主生命周期与首页、目录、搜索、详情和取流。
 */
export default defineSource({
  async init() {
    logInfo("插件初始化完成", { site: `${SITE_URL}${LANG_PATH}` });
  },
  home,
  catalogConfig,
  catalog,
  search,
  getDetail,
  resolvePlay,
});
