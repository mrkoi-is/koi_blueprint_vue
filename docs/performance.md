# 性能诊断与升级

启动时挂接路由和浏览器观测器，卸载时清理。页面进入视口、绘制机会、首屏业务完成分别判定。HTTP 只为可信 API 来源附加 X-Koi-Trace、X-Koi-Parent 与 X-Koi-Attempt；使用跨域 API 时须允许这些请求头。重试沿用逻辑请求标识，每次尝试拥有独立跨度。诊断不保存令牌、请求体或原始网址。

在应用进程中通过 `observations.snapshot()` 检查内存样本，通过 `browserHistory.read()` 检查最后提交的本地记录。写入失败时仍可继续业务，突然退出可能丢失未提交的数据。集中接收器需显式配置。

本仓以应用根目录为升级入口。使用 `node scripts/setup.mjs --performance-upgrade --help` 查看三方迁移命令。先在副本检查原始来源，再预览、核对冲突并验证回退。详见[操作手册](../scripts/performance/README.md)。

发布验证保留体验与历史退化双重门槛。缺少目标环境或可信基线时，只记录功能验收，禁止将合成数据作为业务基线。
