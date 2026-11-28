// pages/index/index.js —— 今日学习主题
const SOURCE_MAP = {
  'cloud.ai': '云开发内置 AI',
  'own-api-key': '自有 API Key',
  'builtin': '内置题库'
}

// 可切换的模型(与云函数 generateTopic 里 MODELS 白名单一致)
const MODEL_OPTIONS = [
  { code: 'hy4-flash', label: '混元 hy4-flash(快)' },
  { code: 'hy4', label: '混元 hy4(更强)' },
  { code: 'hy3', label: '混元 hy3(上一代)' },
  { code: 'deepseek-v4.1-flash', label: 'DeepSeek v4.1 Flash' }
]

Page({
  data: {
    loading: true,
    generating: false,
    topic: null,
    sourceText: '',
    modelLabel: '混元 hy4-flash',
    modelCode: 'hy4-flash',
    today: ''
  },

  onShow() {
    this.setData({ today: this.formatToday() })
    this.loadTopic()
  },

  formatToday() {
    const d = new Date(Date.now() + 8 * 3600 * 1000)
    const s = d.toISOString().slice(0, 10)
    const week = ['日', '一', '二', '三', '四', '五', '六'][new Date(s).getDay()]
    return `${s} 星期${week}`
  },

  loadTopic() {
    this.setData({ loading: true })
    wx.cloud.callFunction({
      name: 'generateTopic',
      data: { action: 'getToday' }
    }).then((res) => {
      const r = res.result || {}
      const t = r.topic
      this.setData({
        loading: false,
        topic: t || null,
        sourceText: t ? this.sourceTextOf(t) : '',
        modelLabel: this.labelOf(r.model),
        modelCode: r.model || 'hy4-flash'
      })
    }).catch((e) => {
      console.error(e)
      this.setData({ loading: false })
      wx.showToast({ title: '云函数调用失败', icon: 'none' })
    })
  },

  sourceTextOf(t) {
    const src = SOURCE_MAP[t.source] || t.source || 'AI'
    return t.model ? `${src} · ${t.model}` : src
  },

  labelOf(code) {
    const found = MODEL_OPTIONS.find((m) => m.code === code)
    return found ? found.label.replace(/\(.*\)/, '') : (code || '混元 hy4-flash')
  },

  // 切换 AI 模型(存到云端 config 集合,定时任务同样生效)
  onPickModel() {
    wx.showActionSheet({
      itemList: MODEL_OPTIONS.map((m) => m.label),
      success: (res) => {
        const picked = MODEL_OPTIONS[res.tapIndex]
        if (!picked || picked.code === this.data.modelCode) return
        wx.showLoading({ title: '切换中...', mask: true })
        wx.cloud.callFunction({
          name: 'generateTopic',
          data: { action: 'setModel', model: picked.code }
        }).then((res2) => {
          wx.hideLoading()
          const r = res2.result || {}
          if (r.success) {
            this.setData({ modelLabel: this.labelOf(picked.code), modelCode: picked.code })
            wx.showToast({
              title: this.data.topic ? '已切换,点「换一个主题」生效' : '已切换 ✓',
              icon: 'none'
            })
          } else {
            wx.showToast({ title: r.message || '切换失败', icon: 'none' })
          }
        }).catch((e) => {
          wx.hideLoading()
          console.error(e)
          wx.showToast({ title: '切换失败,请重试', icon: 'none' })
        })
      }
    })
  },

  // 手动生成 / 换一个(AI 不可用时云函数会自动落回内置题库,必定有结果)
  onGenerate() {
    if (this.data.generating) return
    this.setData({ generating: true })
    wx.showLoading({ title: 'AI 生成中,约 10-30 秒', mask: true })
    wx.cloud.callFunction({
      name: 'generateTopic',
      data: { action: 'generate' }
    }).then((res) => {
      wx.hideLoading()
      const r = res.result || {}
      if (r.success && r.topic) {
        this.setData({
          topic: r.topic,
          sourceText: this.sourceTextOf(r.topic),
          generating: false
        })
        wx.showToast({ title: '已生成 ✓', icon: 'success' })
      } else {
        this.setData({ generating: false })
        wx.showToast({ title: r.message || '生成失败', icon: 'none' })
      }
    }).catch((e) => {
      console.error(e)
      wx.hideLoading()
      this.setData({ generating: false })
      wx.showToast({ title: '生成失败,请重试', icon: 'none' })
    })
  },

  onCopyKeyword(e) {
    const kw = e.currentTarget.dataset.kw
    wx.setClipboardData({
      data: kw,
      success: () => wx.showToast({ title: '已复制,去B站搜索', icon: 'none' })
    })
  },

  goVideos() {
    wx.switchTab({ url: '/pages/videos/videos' })
  },

  goResources() {
    wx.switchTab({ url: '/pages/resources/resources' })
  }
})
