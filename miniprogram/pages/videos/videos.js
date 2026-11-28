// pages/videos/videos.js —— B站视频列表
Page({
  data: {
    loading: true,
    seeding: false,
    list: []
  },

  onShow() {
    this.loadList()
  },

  loadList() {
    this.setData({ loading: true })
    wx.cloud.callFunction({
      name: 'getData',
      data: { collection: 'videos' }
    }).then((res) => {
      const r = res.result || {}
      this.setData({ loading: false, list: r.list || [] })
      if (!r.success) wx.showToast({ title: r.message || '读取失败', icon: 'none' })
    }).catch((e) => {
      console.error(e)
      this.setData({ loading: false })
      wx.showToast({ title: '云函数调用失败', icon: 'none' })
    })
  },

  // 点卡片:mp4 直链 → 进播放页;B站链接 → 复制后去 B站 App 打开
  onTapVideo(e) {
    const item = e.currentTarget.dataset.item
    if (item.type === 'mp4' && item.fileUrl) {
      wx.navigateTo({
        url: `/pages/play/play?title=${encodeURIComponent(item.title)}&fileUrl=${encodeURIComponent(item.fileUrl)}`
      })
      return
    }
    this.copyLink(item)
  },

  copyLink(item) {
    wx.setClipboardData({
      data: item.url || '',
      success: () => wx.showToast({ title: '链接已复制,去B站粘贴', icon: 'none' })
    })
  },

  // 空状态一键初始化(调用 seedData 云函数)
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
