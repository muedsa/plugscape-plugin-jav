/**
 * 构建期被替换的常量标记。
 *
 * 仓库里不保存站点域名和内容敏感文案，源码写成 `DECODE("<Base64>")`；
 * `scripts/decode.mjs` 的 esbuild 插件在打包时把调用换成解码后的字符串字面量，
 * 因此这个函数在构建产物里并不存在。测试环境由 `test/setup.ts` 提供运行时实现。
 */
declare function DECODE(str: string): string;
