# 2027 本科申请中心 · 同学试用

网站由 Sites 托管，使用 ChatGPT 登录和邀请名单。项目、来信和邮箱连接按该站点的用户 ID 隔离。首次可把申请信息粘贴到空白主页，预览再保存。

## 开发

运行 'npm ci'、'npm run dev' 和 'npx tsc --noEmit'。D1 绑定为 DB，迁移在 drizzle/。协作仓库使用空白首页和虚构样例，无生产数据。保持本地 env 文件和生产托管身份配置独立。

## 开通 Outlook 只读试用

在 Microsoft Entra 注册组织账号应用（Web 类型）后，将回调地址登记为同学站点 HTTPS origin 加 '/api/outlook-cloud/callback'。添加委派权限 'Mail.ReadBasic' 并确认测试学校的管理员允许授权。应用请求 'offline_access'，只查询收件箱里的发件人、主题、接收时间和原信链接。申请状态由学生核对原信、确认登记时更新。

Sites 运行时配置如下。凭证由部署者放入托管密钥设置。

| 环境变量 | 用途 |
|---|---|
| OUTLOOK_SITE_ORIGIN | 稳定的 Sites HTTPS origin，不含末尾斜杠 |
| OUTLOOK_CLIENT_ID | Entra Web 应用客户端 ID |
| OUTLOOK_CLIENT_SECRET | Entra Web 应用客户端密钥 |
| OUTLOOK_TOKEN_KEY | 32 字节随机密钥的 base64url 字符串，用于加密刷新令牌 |
| OUTLOOK_SYNC_SECRET | 至少 32 字符的独立调度凭证，用于保护定时入口 |

真实验收依次验证一个受邀学生独立授权、立即检查、只在该账号显示候选、核对后写回、重复检查去重、断开后清除连接。后台任务还需要通过单独的调度运行验收。

## Vercel 调度部署

可单独导入本仓库的 'vercel-automation' 目录作为 Vercel 项目。页面、邀请身份、数据库、Outlook 刷新令牌和候选来信留在 Sites。Vercel 只负责定时请求 Sites 的专用入口。

该目录配置每 15 分钟检查待同步账号，Sites 成功检查后为每个账号设置三小时的下次检查时间。Vercel Hobby 原生 Cron 每天最多一次，因此使用这份定时配置需要支持更高频率的 Vercel 方案。只读接入和立即查信无需 Vercel。

| 环境变量 | 用途 |
|---|---|
| CRON_SECRET | Vercel 调用本项目定时入口的独立随机值 |
| ADMISSIONS_SITE_ORIGIN | 与 Sites 上 OUTLOOK_SITE_ORIGIN 相同 |
| SITES_SERVICE_TOKEN | Sites 签发用于本同学试用站的服务调用凭证 |
| OUTLOOK_SYNC_SECRET | 用于 Sites 定时入口，与 Sites 对应值相同 |

后台检查只返回数量。生产部署后验证首次定时调用和单账号写回，并核对失败后不会推进该账户的检查时间。

协作仓库不绑定生产 Sites 项目。协作者用自己的开发配置；发布目标由维护者配置。
