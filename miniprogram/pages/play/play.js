// pages/play/play.js —— 原生 video 播放 mp4 直链
Page({
  data: {
    title: '视频播放',
    fileUrl: ''
  },

  onLoad(options) {
    const title = options.title ? decodeURIComponent(options.title) : '视频播放'
    const fileUrl = options.fileUrl ? decodeURIComponent(options.fileUrl) : ''
    this.setData({ title, fileUrl })
    wx.setNavigationBarTitle({ title })
    this.videoCtx = fileUrl ? wx.createVideoContext('player') : null
  },

  onUnload() {
    if (this.videoCtx) this.videoCtx.stop()
  }
})
