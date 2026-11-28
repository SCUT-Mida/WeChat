/**
 * 云函数 seedData
 * 一次性初始化:创建 topics / videos / resources 三个集合,并灌入 AI Infra 学习示例数据。
 * 触发方式(任选其一):
 *  - 开发者工具 → 云函数 → seedData → 云端测试,事件填 {}
 *  - 小程序端:视频页/资料页在空状态下点「一键初始化示例数据」
 * 传 { reset: true } 会先清空三集合再重新灌入。
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const COLLECTIONS = ['topics', 'videos', 'resources', 'config']

// ---------------- B站视频(搜索/主页直链,长期有效;type=mp4 时走原生 video 播放) ----------------
const VIDEOS = [
  {
    title: '李沐「论文精读」系列',
    desc: 'Transformer / BERT / GPT / RLHF 等大模型必读论文的中文精讲,打基础首选。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=%E6%9D%8E%E6%B2%90%20%E8%AE%BA%E6%96%87%E7%B2%BE%E8%AF%BB',
    channel: '跟李沐学AI',
    keywords: ['论文精读', 'Transformer'],
    sort: 1
  },
  {
    title: 'vLLM 推理框架入门到实战',
    desc: 'PagedAttention、continuous batching、多卡部署,推理引擎第一大热门。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=vLLM%20%E6%95%99%E7%A8%8B',
    channel: 'B站搜索聚合',
    keywords: ['vLLM', '推理加速'],
    sort: 2
  },
  {
    title: 'SGLang 与推理服务化',
    desc: 'RadixAttention、结构化输出、高并发服务部署,工业界新宠。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=SGLang%20%E6%8E%A8%E7%90%86',
    channel: 'B站搜索聚合',
    keywords: ['SGLang', '服务化'],
    sort: 3
  },
  {
    title: 'CUDA 编程零基础入门',
    desc: 'Grid/Block/Warp 线程模型、显存层级、性能优化第一课。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=CUDA%20%E7%BC%96%E7%A8%8B%20%E5%85%A5%E9%97%A8',
    channel: 'B站搜索聚合',
    keywords: ['CUDA', 'GPU'],
    sort: 4
  },
  {
    title: 'DeepSpeed 分布式训练实战',
    desc: 'ZeRO-1/2/3、offload、混合精度,单卡到多卡的训练扩展。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=DeepSpeed%20%E8%AE%AD%E7%BB%83',
    channel: 'B站搜索聚合',
    keywords: ['DeepSpeed', '分布式训练'],
    sort: 5
  },
  {
    title: 'Megatron 张量并行 / 流水线并行精讲',
    desc: '看懂千卡训练背后的 TP/PP/DP 三维并行。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=Megatron%20%E5%BC%A0%E9%87%8F%E5%B9%B6%E8%A1%8C',
    channel: 'B站搜索聚合',
    keywords: ['Megatron', '并行训练'],
    sort: 6
  },
  {
    title: '大模型量化(GPTQ/AWQ)专题',
    desc: 'INT8/INT4 量化原理与实操,小显存跑大模型的必修课。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=%E5%A4%A7%E6%A8%A1%E5%9E%8B%20%E9%87%8F%E5%8C%96%20AWQ',
    channel: 'B站搜索聚合',
    keywords: ['量化', 'INT4'],
    sort: 7
  },
  {
    title: 'Kubernetes 上的机器学习平台',
    desc: 'GPU 资源调度、任务队列、弹性伸缩,Infra 的运维半场。',
    type: 'bilibili',
    url: 'https://search.bilibili.com/all?keyword=kubernetes%20GPU%20%E6%9C%BA%E5%99%A8%E5%AD%A6%E4%B9%A0',
    channel: 'B站搜索聚合',
    keywords: ['K8s', '调度'],
    sort: 8
  }
]

// ---------------- AI Infra 资料库(官网/文档/GitHub,均为长期稳定链接) ----------------
const RESOURCES = [
  { name: 'vLLM 官方文档', url: 'https://docs.vllm.ai', category: '推理加速', desc: '最流行的开源推理引擎,PagedAttention 出处', sort: 1 },
  { name: 'SGLang (GitHub)', url: 'https://github.com/sgl-project/sglang', category: '推理加速', desc: 'RadixAttention 与高性能推理服务框架', sort: 2 },
  { name: 'TensorRT-LLM (GitHub)', url: 'https://github.com/NVIDIA/TensorRT-LLM', category: '推理加速', desc: 'NVIDIA 官方 LLM 推理优化库', sort: 3 },
  { name: 'llama.cpp (GitHub)', url: 'https://github.com/ggerganov/llama.cpp', category: '推理加速', desc: 'CPU/边缘端量化推理的事实标准', sort: 4 },

  { name: 'DeepSpeed 官网', url: 'https://www.deepspeed.ai', category: '训练与并行', desc: 'ZeRO 系列显存优化与分布式训练', sort: 5 },
  { name: 'Megatron-LM (GitHub)', url: 'https://github.com/NVIDIA/Megatron-LM', category: '训练与并行', desc: 'NVIDIA 大模型训练并行框架', sort: 6 },
  { name: 'Hugging Face Transformers 文档', url: 'https://huggingface.co/docs/transformers', category: '训练与并行', desc: '模型加载/微调/训练生态总入口', sort: 7 },
  { name: 'HF 国内镜像 hf-mirror', url: 'https://hf-mirror.com', category: '训练与并行', desc: '国内下载模型权重加速镜像', sort: 8 },

  { name: 'CUDA 官方文档', url: 'https://docs.nvidia.com/cuda/', category: 'CUDA与算子', desc: 'CUDA Toolkit 全套官方文档', sort: 9 },
  { name: 'OpenAI Triton', url: 'https://openai.github.io/triton/', category: 'CUDA与算子', desc: '用 Python 写高性能 GPU 算子', sort: 10 },
  { name: 'NCCL (GitHub)', url: 'https://github.com/NVIDIA/nccl', category: 'CUDA与算子', desc: '多卡集合通信库,AllReduce 实现', sort: 11 },

  { name: 'Ray 官网', url: 'https://ray.io', category: '集群与调度', desc: '分布式 AI 计算框架(Ray Train/Serve/Tune)', sort: 12 },
  { name: 'Kubernetes 中文文档', url: 'https://kubernetes.io/zh-cn/docs/', category: '集群与调度', desc: 'GPU 集群调度与任务编排基础', sort: 13 },

  { name: 'AISystem 开源课程', url: 'https://github.com/chenzomi12/AISystem', category: '课程与论文', desc: 'AI 系统全栈中文开源课程,体系化补齐 Infra 知识', sort: 14 },
  { name: '论文精读系列(B站)', url: 'https://search.bilibili.com/all?keyword=%E6%9D%8E%E6%B2%90%20%E8%AE%BA%E6%96%87%E7%B2%BE%E8%AF%BB', category: '课程与论文', desc: '李沐团队经典论文中文精讲合集', sort: 15 }
]

exports.main = async (event) => {
  const reset = !!(event && event.reset)
  const result = { success: true, created: {}, seeded: {}, warning: null }

  try {
    // 1. 建集合(已存在会抛错,忽略即可)
    for (const name of COLLECTIONS) {
      try {
        await db.createCollection(name)
        result.created[name] = true
      } catch (e) {
        result.created[name] = /exist/i.test(e.errMsg || e.message || '') ? 'exists' : 'failed'
        if (result.created[name] === 'failed') {
          result.warning = `集合 ${name} 创建失败,请在云开发控制台手动创建。原始错误: ${e.message}`
        }
      }
    }

    // 2. reset 时清空
    if (reset) {
      for (const name of COLLECTIONS) {
        await db.collection(name).where({ _id: _.neq('') }).remove().catch(() => {})
      }
    }

    // 3. 灌数据(避免重复灌入:videos/resources 已有数据时跳过,除非 reset)
    for (const [name, rows] of [['videos', VIDEOS], ['resources', RESOURCES]]) {
      const existed = await db.collection(name).count()
      if (existed.total > 0 && !reset) {
        result.seeded[name] = 'skipped(已有数据)'
        continue
      }
      for (const row of rows) {
        await db.collection(name).add({ data: { ...row, createdAt: Date.now() } })
      }
      result.seeded[name] = rows.length
    }

    // 4. 初始化模型配置(仅当不存在时写默认值,不覆盖用户在小程序端已切换的模型)
    try {
      await db.collection('config').doc('app').get()
    } catch (e) {
      await db.collection('config').doc('app')
        .set({ data: { aiModel: 'hy4-flash', updatedAt: Date.now() } })
      result.seeded['config'] = 'app'
    }

    if (result.warning) result.success = false
    return result
  } catch (e) {
    console.error('seedData error', e)
    return { success: false, message: e.message || String(e), detail: result }
  }
}
