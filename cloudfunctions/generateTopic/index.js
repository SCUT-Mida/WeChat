/**
 * 云函数 generateTopic
 * 职责:
 *  1. 定时触发(每天 08:00,见 config.json)或前端手动触发 → 调 AI 生成"今日学习主题" → 写入 topics 集合
 *  2. 前端查询今日主题(action = getToday)
 *
 * AI 调用三级策略(密钥永不进前端):
 *  A. cloud.ai()      —— 云开发内置大模型能力(wx-server-sdk 新版自带,优先消耗免费额度,零 Key)
 *  B. 自有 API Key    —— 在云函数「环境变量」配置 AI_API_KEY(+ 可选 AI_BASE_URL / AI_MODEL),走 OpenAI 兼容协议
 *  C. 内置题库兜底    —— AI 均不可用时,按日期轮换本地题库,保证功能永不空白
 */
const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, timeout: 60000 })
const db = cloud.database()
const TOPICS = 'topics'
const CONFIG = 'config'

// 可在小程序端切换的模型(「AI 小程序成长计划」免费额度可抵扣,且当前个人版套餐已开启)
// 注:个人版套餐仅支持混元系模型;如升级套餐开启了 DeepSeek,把 'deepseek-v4.1-flash' 加回即可
const MODELS = ['hy4-flash', 'hy4']
const DEFAULT_MODEL = 'hy4-flash'

// ---------------- 入口 ----------------
exports.main = async (event) => {
  // 定时触发器的事件带 Type: 'Timer'
  const action = event.Type === 'Timer' ? 'generate' : event.action || 'getToday'

  try {
    if (action === 'getToday') {
      return await getToday()
    }
    if (action === 'generate') {
      return await generateAndSave(event.model)
    }
    if (action === 'getConfig') {
      return { success: true, model: await resolveModel() }
    }
    if (action === 'setModel') {
      return await setModel(event.model)
    }
    return { success: false, message: '未知 action: ' + action }
  } catch (e) {
    console.error('generateTopic error', e)
    return { success: false, message: e.message || String(e) }
  }
}

// ---------------- 查询今日主题 ----------------
async function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000) // 云函数 UTC,换算到北京时间
  return d.toISOString().slice(0, 10)
}

// 集合不存在(-502005 ResourceNotFound)判定:首次使用时优雅降级,不抛原始错误
function isCollectionMissing(e) {
  const msg = (e && (e.errMsg || e.message)) || ''
  return /-502005|ResourceNotFound|not\s?exist/i.test(msg)
}

async function ensureCollection(name) {
  try {
    await db.createCollection(name)
  } catch (e) { /* 集合已存在,忽略 */ }
}

// ---------------- 查询今日主题 ----------------
async function getToday() {
  let topic = null
  try {
    const res = await db.collection(TOPICS).where({ date: todayStr() }).limit(1).get()
    topic = res.data[0] || null
  } catch (e) {
    if (!isCollectionMissing(e)) throw e // 集合未建 → 视为今日无主题;其他错误照常抛出
  }
  return { success: true, topic, model: await resolveModel() }
}

// ---------------- 生成并落库(按 date 幂等更新) ----------------
async function generateAndSave(explicitModel) {
  const date = todayStr()
  await ensureCollection(TOPICS) // 首次使用自动建集合,不依赖 seedData
  const model = await resolveModel(explicitModel)
  const recent = await db.collection(TOPICS)
    .orderBy('createdAt', 'desc').limit(7).get()
    .catch(() => ({ data: [] }))
  const recentTitles = recent.data.map((t) => t.title)

  const { topic, source } = await buildTopic(recentTitles, model)
  const doc = { ...topic, date, createdAt: Date.now(), model, source }

  const existed = await db.collection(TOPICS).where({ date }).limit(1).get()
  if (existed.data.length > 0) {
    await db.collection(TOPICS).doc(existed.data[0]._id).update({ data: doc })
    doc._id = existed.data[0]._id
  } else {
    const added = await db.collection(TOPICS).add({ data: doc })
    doc._id = added._id
  }
  return { success: true, topic: doc, source, model }
}

// ---------------- 模型选择 ----------------
// 优先级:前端显式指定 > config 集合(小程序端切换结果,定时任务同样生效)> 环境变量 > 默认
async function resolveModel(explicit) {
  if (explicit && MODELS.includes(explicit)) return explicit
  try {
    const res = await db.collection(CONFIG).doc('app').get()
    if (res.data && MODELS.includes(res.data.aiModel)) return res.data.aiModel
  } catch (e) { /* 无配置文档或集合,忽略走默认 */ }
  return process.env.AI_CLOUD_MODEL || DEFAULT_MODEL
}

// 小程序端切换模型:白名单校验后写入 config 集合
async function setModel(model) {
  if (!MODELS.includes(model)) {
    return { success: false, message: '不支持的模型: ' + model }
  }
  try {
    await db.createCollection(CONFIG)
  } catch (e) { /* 集合已存在 */ }
  await db.collection(CONFIG).doc('app').set({ data: { aiModel: model, updatedAt: Date.now() } })
  return { success: true, model }
}

// ---------------- AI 三级策略 ----------------
async function buildTopic(recentTitles, model) {
  const prompt = makePrompt(recentTitles)

  // A. 云开发内置 AI(零 Key,优先)
  try {
    if (typeof cloud.ai === 'function') {
      const text = await callCloudAI(prompt, model)
      return { topic: parseTopic(text), source: 'cloud.ai' }
    }
  } catch (e) {
    console.warn('cloud.ai 失败,尝试下一策略:', e.message)
  }

  // B. 环境变量里的自有 Key(DeepSeek 等 OpenAI 兼容接口)
  const apiKey = process.env.AI_API_KEY
  if (apiKey) {
    try {
      const text = await callDeepSeekCompatible(prompt, apiKey)
      return { topic: parseTopic(text), source: 'own-api-key' }
    } catch (e) {
      console.warn('自有 Key 调用失败,尝试下一策略:', e.message)
    }
  }

  // C. 内置题库兜底
  return { topic: builtinTopic(), source: 'builtin' }
}

function makePrompt(recentTitles) {
  const avoid = recentTitles.length
    ? `\n最近 7 天已学过的主题(请避开重复方向):${recentTitles.join('、')}`
    : ''
  return `请为一名 AI Infra 方向的工程师生成"今日 30 分钟学习主题"。可围绕:推理框架(vLLM/SGLang/TensorRT-LLM)、训练与并行(DeepSpeed/Megatron)、CUDA 与算子(Triton/NCCL)、模型量化、GPU 集群调度(Ray/K8s)、推理服务化等。${avoid}
严格只输出如下 JSON,不要任何多余文字:
{
  "title": "主题名,20字以内",
  "summary": "2句话说明今天为什么学它、能解决什么问题",
  "tasks": ["30分钟内可完成的递进小任务1", "任务2", "任务3"],
  "tags": ["标签1", "标签2"],
  "videoKeywords": ["适合去B站搜索的关键词"],
  "category": "从这些分类中选一个:推理加速/训练与并行/CUDA与算子/集群与调度/量化与压缩/课程与论文"
}`
}

async function callCloudAI(prompt, model) {
  const ai = cloud.ai()
  const modelClient = ai.createModel('cloudbase')
  const res = await modelClient.generateText({
    model, // 由 resolveModel 决定:小程序端切换 > 环境变量 AI_CLOUD_MODEL > 默认
    messages: [
      { role: 'system', content: '你是一个 AI Infra 学习规划助手,只输出严格 JSON。' },
      { role: 'user', content: prompt }
    ]
  })
  const text = (res && (res.text || (res.choices && res.choices[0] &&
    res.choices[0].message && res.choices[0].message.content))) || ''
  if (!text) throw new Error('cloud.ai 返回为空')
  return text
}

function callDeepSeekCompatible(prompt, apiKey) {
  const base = process.env.AI_BASE_URL || 'https://api.deepseek.com'
  const body = JSON.stringify({
    model: process.env.AI_MODEL || 'deepseek-chat',
    messages: [
      { role: 'system', content: '你是一个 AI Infra 学习规划助手,只输出严格 JSON。' },
      { role: 'user', content: prompt }
    ],
    response_format: { type: 'json_object' },
    temperature: 1.2,
    max_tokens: 1200
  })
  return new Promise((resolve, reject) => {
    const req = https.request(
      `${base}/chat/completions`,
      {
        method: 'POST',
        timeout: 45000,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body)
        }
      },
      (res) => {
        let data = ''
        res.on('data', (c) => (data += c))
        res.on('end', () => {
          try {
            const json = JSON.parse(data)
            const text = json.choices && json.choices[0] &&
              json.choices[0].message && json.choices[0].message.content
            if (text) return resolve(text)
            reject(new Error('AI 接口响应异常: ' + data.slice(0, 300)))
          } catch (e) {
            reject(new Error('AI 接口响应解析失败: ' + data.slice(0, 300)))
          }
        })
      }
    )
    req.on('timeout', () => req.destroy(new Error('AI 请求超时(45s)')))
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

// ---------------- 解析与兜底 ----------------
function parseTopic(raw) {
  let text = String(raw).trim()
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/) // 剥掉 markdown 代码围栏
  if (m) text = m[1].trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) text = text.slice(start, end + 1)

  const obj = JSON.parse(text)
  if (!obj.title) throw new Error('AI 输出缺少 title')
  return {
    title: String(obj.title).slice(0, 40),
    summary: String(obj.summary || '').slice(0, 300),
    tasks: (Array.isArray(obj.tasks) ? obj.tasks : []).map((t) => String(t)).slice(0, 5),
    tags: (Array.isArray(obj.tags) ? obj.tags : []).map((t) => String(t)).slice(0, 4),
    videoKeywords: (Array.isArray(obj.videoKeywords) ? obj.videoKeywords : [])
      .map((t) => String(t)).slice(0, 3),
    category: String(obj.category || '课程与论文')
  }
}

const BUILTIN_TOPICS = [
  {
    title: 'vLLM 与 PagedAttention',
    summary: 'vLLM 把操作系统分页思想搬进了 KV Cache 管理,是当前推理吞吐最高的开源框架之一。理解它就理解了现代推理引擎的核心。',
    tasks: ['浏览 vLLM 官方文档,了解 PagedAttention 原理', '看一节 B站 vLLM 入门视频', '记下 continuous batching 与传统 static batching 的区别'],
    tags: ['推理加速', 'vLLM'], videoKeywords: ['vLLM 教程'], category: '推理加速'
  },
  {
    title: 'KV Cache:显存都去哪了',
    summary: '长上下文推理的显存大头是 KV Cache。算清一笔账,你就知道为什么 32K 上下文这么贵、以及 GQA/MQA 为何重要。',
    tasks: ['手算 7B 模型 FP16 下 4K 上下文的 KV Cache 大小', '查一下 GQA 如何减少 KV 头数', '看一节 KV Cache 优化视频'],
    tags: ['推理加速', '显存优化'], videoKeywords: ['KV Cache 大模型'], category: '推理加速'
  },
  {
    title: 'DeepSpeed ZeRO 显存切分',
    summary: 'ZeRO-1/2/3 通过切分优化器状态、梯度、参数,让有限显存也能训大模型。这是分布式训练的必修课。',
    tasks: ['阅读 DeepSpeed 官网 ZeRO 章节', '画出 ZeRO-3 下各卡保存内容的示意图', '对比 ZeRO-2 与 ZeRO-3 的通信量差异'],
    tags: ['训练与并行', 'DeepSpeed'], videoKeywords: ['DeepSpeed 训练实战'], category: '训练与并行'
  },
  {
    title: 'CUDA 入门:从 SM 到显存层级',
    summary: 'GPU 编程的心智模型 = 海量线程 + 显存层级。打好这个基础,后续看 Triton、算子优化都不虚。',
    tasks: ['看一节 CUDA 架构入门视频', '理解 Grid/Block/Warp/Thread 的层级关系', '记下全局内存、共享内存、寄存器的带宽量级'],
    tags: ['CUDA', 'GPU架构'], videoKeywords: ['CUDA 编程 入门'], category: 'CUDA与算子'
  },
  {
    title: '用 Triton 写第一个算子',
    summary: 'Triton 让你用 Python 写接近 CUDA 性能的算子,是大模型算子开发的主流选择。先跑通 fused softmax 案例。',
    tasks: ['浏览 OpenAI Triton 官方教程目录', '精读 vector-add 示例代码', '理解 block 指针与掩码的作用'],
    tags: ['CUDA与算子', 'Triton'], videoKeywords: ['Triton 算子 教程'], category: 'CUDA与算子'
  },
  {
    title: 'NCCL 与 AllReduce 通信',
    summary: '多卡训练里,通信常常是真正的瓶颈。搞懂 Ring AllReduce 的带宽利用原理,就懂了为什么网络拓扑这么值钱。',
    tasks: ['看图理解 Ring-AllReduce 的两阶段过程', '算一算 8 卡 AllReduce 每卡通信量', '了解 NVLink 与 PCIe 带宽差异'],
    tags: ['集群与调度', 'NCCL'], videoKeywords: ['NCCL 集合通信'], category: '集群与调度'
  },
  {
    title: '模型量化:GPTQ 与 AWQ',
    summary: '量化是"小显存跑大模型"的第一杠杆。对比权重量化两大流派,理解精度损失从哪来。',
    tasks: ['阅读 AWQ 论文的方法部分', '对比 INT8 与 INT4 的显存/速度收益', '了解 lmdeploy 或 vLLM 中如何加载量化模型'],
    tags: ['量化与压缩', 'INT4'], videoKeywords: ['大模型 量化 GPTQ AWQ'], category: '量化与压缩'
  },
  {
    title: 'Megatron-LM:张量并行与流水线并行',
    summary: '千卡训大模型的两大并行支柱。重点理解 TP 为什么切注意力头、PP 为什么有 bubble。',
    tasks: ['看一节 Megatron 并行讲解视频', '画出 TP+PP 二维切分示意图', '记下 TP/PP/DP 各自适合的规模'],
    tags: ['训练与并行', 'Megatron'], videoKeywords: ['Megatron 张量并行'], category: '训练与并行'
  },
  {
    title: '推理服务化:continuous batching',
    summary: '从"跑通模型"到"做成服务",关键在调度。SGLang/vLLM 的 continuous batching 是吞吐提升的功臣。',
    tasks: ['对比 static batching 与 continuous batching 图示', '了解请求队列与抢占机制', '查一下 SGLang 的 RadixAttention 是什么'],
    tags: ['推理加速', '服务化'], videoKeywords: ['SGLang 推理'], category: '推理加速'
  },
  {
    title: 'GPU 集群调度:Ray 与 K8s',
    summary: 'AI Infra 的"运维半场":任务如何排队、GPU 如何分配、故障如何恢复。Ray 与 K8s 是两大主角。',
    tasks: ['浏览 Ray 官方首页了解定位', '看一节 K8s 跑 GPU 任务的入门视频', '对比 Ray Cluster 与 K8s Job 的适用场景'],
    tags: ['集群与调度', 'Ray'], videoKeywords: ['Ray 分布式 教程'], category: '集群与调度'
  }
]

function builtinTopic() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  const seed = d.getUTCFullYear() * 372 + (d.getUTCMonth() + 1) * 31 + d.getUTCDate()
  return { ...BUILTIN_TOPICS[seed % BUILTIN_TOPICS.length] }
}
