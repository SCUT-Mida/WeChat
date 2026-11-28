# AI Infra 学习助手(微信小程序 · 云开发版)

每天由 AI 自动生成一个「30 分钟学习主题」,配套 B站视频与 AI Infra 精选资料。方案来自 DeepSeek 对话:移动端、免费、无服务器、能调 AI,API Key 全程不进前端。

## 目录结构

```
├── miniprogram/              # 小程序前端
│   ├── app.js                # wx.cloud.init(默认环境,多环境需填 env ID)
│   ├── app.json              # 页面 + tabBar 配置
│   ├── pages/
│   │   ├── index/            # 今日主题(展示 / 立即生成 / 换一个)
│   │   ├── videos/           # B站视频列表(点击复制链接;mp4 直链走播放页)
│   │   ├── play/             # 原生 video 播放页
│   │   └── resources/        # AI Infra 资料库(分类 + 搜索 + 复制链接)
│   └── images/tab/           # tabBar 图标
├── cloudfunctions/           # 云函数
│   ├── generateTopic/        # 核心:AI 生成每日主题(带每日 8:00 定时触发器)
│   ├── getData/              # 前端读数据统一入口(服务端身份,免配集合权限)
│   └── seedData/             # 一次性初始化:建集合 + 灌入示例数据
├── project.config.json       # 已配置 miniprogramRoot / cloudfunctionRoot
└── README.md
```

## 首次落地步骤(约 10 分钟)

### 1. 开通云开发
打开微信开发者工具导入本项目(目录 `E:\Code\WeChat`),点工具栏 **「云开发」** 按钮 → 按引导**开通环境**(新账号免费)。记下环境 ID(形如 `cloud1-xxxx`)。

> 项目默认使用「默认环境」,单环境账号无需改代码。若你有多个环境,打开 `miniprogram/app.js` 按注释填入 env ID。

### 2. 部署 3 个云函数
每个云函数目录**右键**(在开发者工具资源管理器里):
- `cloudfunctions/generateTopic` → **上传并部署:云端安装依赖**
- `cloudfunctions/getData` → 同上
- `cloudfunctions/seedData` → 同上

### 3. 上传定时触发器
展开 `cloudfunctions/generateTopic`,右键 `config.json` → **上传触发器**。
此后**每天 08:00** 自动生成当日主题,无需打开小程序。

> 建议同时到 云开发控制台 → 云函数 → `generateTopic` → 函数配置,把**超时时间调到 60 秒**(AI 生成可能超过默认 20 秒)。

### 4. 初始化数据(两种方式任选)
- **方式 A(推荐)**:在小程序里切到「视频」或「资料库」tab,点 **「一键初始化示例数据」**(会自动建 3 个集合并灌入 B站视频 / AI Infra 资料);
- **方式 B**:云开发控制台 → 云函数 → `seedData` → 云端测试,事件参数填 `{}`。

### 5. 生成今日主题
回到首页,点 **「立即生成今日主题」**。完成,应用已可用。

## AI 调用策略(密钥安全)

`generateTopic` 按以下顺序尝试,任一成功即返回:

| 级别 | 方式 | 前置条件 | 费用 |
|---|---|---|---|
| A | `cloud.ai()` 内置大模型 | 无(wx-server-sdk 4.0.2 自带,默认已用) | 优先消耗微信免费 AI 额度,**零配置** |
| B | 自有 Key(DeepSeek 等 OpenAI 兼容接口) | 云函数环境变量 | 按 API 计费 |
| C | 内置题库(10 个 AI Infra 主题按日期轮换) | 无 | 免费,永不失败 |

### 关于「AI 小程序成长计划」额度(重要)

成长计划发放的是 **10 亿混元 Token 资源包(6 个月有效),绑定在云开发环境上,不是 API Key**——审批通过后无需任何配置,本项目路径 A 的 `cloud.ai()` 调用会自动抵扣免费额度。

- **可用模型**(可抵扣额度):`hy4-flash`(本项目默认)/ `hy4` / `hy3` / `deepseek-v4.1-flash`
- **前提**:云开发控制台 → AI 能力,确认**模型调用开关已启用**
- **查用量**:云开发控制台 → 「AI 模型用量」,消耗到 80%/90%/100% 会公众号提醒
- **切换模型**:直接在小程序首页顶部「AI 模型」栏点「切换」。**当前清单为 `hy4-flash` / `hy4`**(个人版套餐仅支持混元系;若升级套餐开启 DeepSeek 模型,把 `'deepseek-v4.1-flash'` 加回云函数 `MODELS` 白名单和前端 `MODEL_OPTIONS` 两处即可)。选择存于云端 `config` 集合,**每日 8:00 定时任务同样按已选模型执行**;环境变量 `AI_CLOUD_MODEL` 仅在小程序端从未切换过时生效

**配置自有 Key(可选,路径 B)**:
云开发控制台 → 云函数 → `generateTopic` → 函数配置 → 环境变量:

| 键 | 说明 | 示例 |
|---|---|---|
| `AI_API_KEY` | 必填(启用路径 B 时) | `sk-xxxx` |
| `AI_BASE_URL` | 可选,默认 `https://api.deepseek.com` | 任何 OpenAI 兼容网关 |
| `AI_MODEL` | 可选,默认 `deepseek-chat` | — |
| `AI_CLOUD_MODEL` | 可选,路径 A 模型名;**优先级低于小程序端「AI 模型」切换**,默认 `hy4-flash`(免费额度可抵扣) | `hy3` / `deepseek-v4.1-flash` |

> Key 只存在云函数环境变量,前端代码里没有任何密钥;首页会显示每个主题的实际来源(内置 AI / 自有 Key / 内置题库)。

## 数据库集合

| 集合 | 内容 | 写入方 |
|---|---|---|
| `topics` | 每日学习主题(date 字段幂等更新,含生成所用 model/source) | generateTopic |
| `videos` | B站视频/课程条目 | seedData |
| `resources` | AI Infra 官网资料(分类) | seedData |
| `config` | 应用配置(当前 aiModel 等,doc id 固定为 `app`) | 小程序端「AI 模型」切换 |

前端全部通过 `getData` 云函数读取(服务端身份),**无需**在控制台逐个改集合权限。

想修改示例数据?直接改 `cloudfunctions/seedData/index.js` 顶部的 `VIDEOS` / `RESOURCES` 数组,重新部署后在小程序里调 `seedData` 传 `{"reset": true}` 即可重灌。

## 免费额度与上线提醒

- 开发调试阶段:云环境免费,AI 走免费额度,总成本 0 元。
- ⚠️ 小程序**正式发布上线**后,免费环境会在 15 天后到期(届时约 19.9 元/月)。自学工具可以一直用「开发版/体验版」自用,零成本。

## 常见问题

- **点生成报「云函数调用失败」**:先确认第 2 步三个云函数都已「上传并部署:云端安装依赖」。
- **视频/资料页初始化报错**:多半是 `seedData` 未部署或集合创建失败,看弹窗提示,或在控制台手动建 `topics`/`videos`/`resources` 三个集合后重试。
- **定时任务没跑**:控制台 → 云函数 → `generateTopic` → 触发器,确认 `dailyTopicTrigger` 存在;日志里可查每次执行记录。
