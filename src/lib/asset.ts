/** 拼接兼容子路径部署（base: './'）的静态资源地址 */
export const assetUrl = (path: string) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`
