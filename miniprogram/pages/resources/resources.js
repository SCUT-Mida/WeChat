// pages/resources/resources.js —— AI Infra 资料库(按分类分组 + 搜索)
Page({
  data: {
    loading: true,
    seeding: false,
    all: [],            // 全部资料(扁平)
    groups: [],         // 原始分组
    filteredGroups: [], // 搜索后分组
    keyword: '',
    searching: false
  },

  onShow() {
    this.loadList()
  },

  loadList() {
    this.setData({ loading: true })
    wx.cloud.callFunction({
      name: 'getData',
      data: { collection: 'resources' }
    }).then((res) => {
      const r = res.result || {}
      const list = r.list || []
      const groups = this.groupBy(list)
      this.setData({
        loading: false,
        all: list,
        groups,
        filteredGroups: groups,
        searching: list.length > 0
      })
    }).catch((e) => {
      console.error(e)
      this.setData({ loading: false })
      wx.showToast({ title: '云函数调用失败', icon: 'none' })
    })
  },

  groupBy(list) {
    const map = {}
    const order = []
    for (const item of list) {
      const cat = item.category || '其他'
      if (!map[cat]) {
        map[cat] = []
        order.push(cat)
      }
      map[cat].push(item)
    }
    return order.map((category) => ({ category, items: map[category] }))
  },

  onSearchInput(e) {
    const keyword = (e.detail.value || '').trim().toLowerCase()
    let filteredGroups = this.data.groups
    if (keyword) {
      filteredGroups = this.data.groups
        .map((g) => ({
          category: g.category,
          items: g.items.filter((it) =>
            (it.name || '').toLowerCase().includes(keyword) ||
            (it.category || '').toLowerCase().includes(keyword) ||
            (it.desc || '').toLowerCase().includes(keyword)
          )
        }))
        .filter((g) => g.items.length > 0)
    }
    this.setData({ keyword: e.detail.value, filteredGroups })
  },

  onClearSearch() {
    this.setData({ keyword: '', filteredGroups: this.data.groups })
  },

  onCopyLink(e) {
    const { url, name } = e.currentTarget.dataset
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: `「${name}」链接已复制`, icon: 'none' })
    })
  },

  onSeed() {
    if (this.data.seeding) return
    this.setData({ seeding: true })
    wx.showLoading({ title: '初始化中...', mask: true })
    wx.cloud.callFunction({ name: 'seedData', data: {} })
      .then((res) => {
        wx.hideLoading()
        const r = res.result || {}
        this.setData({ seeding: false })
        if (r.success) {
          wx.showToast({ title: '初始化完成 ✓', icon: 'success' })
          this.loadList()
        } else {
          wx.showModal({ title: '初始化未完成', content: r.message || r.warning || '请查看云函数日志', showCancel: false })
        }
      })
      .catch((e) => {
        wx.hideLoading()
        this.setData({ seeding: false })
        console.error(e)
        wx.showToast({ title: '调用失败,先部署 seedData', icon: 'none' })
      })
  }
})
