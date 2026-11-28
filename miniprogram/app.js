// app.js
App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('基础库过低,无法使用云能力。请在开发者工具中把基础库调到 2.2.3 以上')
      return
    }
    // 不指定 env 时默认使用账号的“默认云环境”(新账号只有一个免费环境,开箱即用)
    // 如果你有多个环境,取消下行注释并填入环境 ID(形如 cloud1-xxxx)
    // wx.cloud.init({ env: 'cloud1-xxxxxxxx', traceUser: true })
    wx.cloud.init({ traceUser: true })
  },
  globalData: {}
})
