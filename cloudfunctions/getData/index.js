/**
 * 云函数 getData
 * 前端统一读取入口:云函数以服务端身份读库,天然绕过集合的"仅创建者可读写"默认权限,
 * 省去在前端逐个集合改权限的步骤。
 * 入参: { collection: 'videos' | 'resources' | 'topics', date?: 'YYYY-MM-DD'(topics 专用) }
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const ALLOWED = ['videos', 'resources', 'topics']

exports.main = async (event) => {
  const name = event.collection
  if (!ALLOWED.includes(name)) {
    return { success: false, message: '非法集合名: ' + name }
  }
  try {
    if (name === 'topics') {
      const date = event.date || todayStr()
      const res = await db.collection(name).where({ date }).limit(1).get()
      return { success: true, item: res.data[0] || null }
    }
    const res = await db.collection(name)
      .orderBy('sort', 'asc').limit(100).get()
    return { success: true, list: res.data }
  } catch (e) {
    const msg = (e && (e.errMsg || e.message)) || ''
    if (/-502005|ResourceNotFound|not\s?exist/i.test(msg)) {
      // 集合还没建(首次使用):返回空数据,前端展示带「一键初始化」引导的空状态
      return name === 'topics' ? { success: true, item: null } : { success: true, list: [] }
    }
    console.error('getData error', e)
    return { success: false, message: e.message || String(e) }
  }
}

function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}
