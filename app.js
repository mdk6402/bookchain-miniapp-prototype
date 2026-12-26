const CLOUD_ENV_ID = 'wispy-dolphin-d3g5ck34k80b8c225';

App({
  globalData: { demoMode: true, cloudReady: false, cloudInitError: '' },
  onLaunch() {
    if (!wx.cloud) {
      this.globalData.cloudInitError = '当前微信基础库不支持云开发。';
    } else {
      try {
        wx.cloud.init({ env: CLOUD_ENV_ID, traceUser: true });
        this.globalData.cloudReady = true;
      } catch (error) {
        this.globalData.cloudInitError = error.message || error.errMsg || 'CloudBase 初始化失败。';
      }
    }
    if (!wx.getStorageSync('bookchain_listings')) {
      wx.setStorageSync('bookchain_listings', [
        { id: 'b1', title: '高等数学（第七版）上册', author: '同济大学数学科学学院', publisher: '高等教育出版社', isbn: '9787040396638', price: 18, condition: '轻微笔记', course: '高等数学A', location: '南区宿舍', tag: '课程匹配', cover: '📘' },
        { id: 'b2', title: '大学物理（第三版）', author: '吴王杰', publisher: '科学出版社', isbn: '9787030559752', price: 22, condition: '保存较新', course: '大学物理', location: '图文信息中心', tag: '版本待核验', cover: '📗' },
        { id: 'b3', title: '线性代数（第六版）', author: '同济大学数学科学学院', publisher: '高等教育出版社', isbn: '9787040578585', price: 15, condition: '少量划线', course: '线性代数', location: '北区宿舍', tag: '课程匹配', cover: '📙' }
      ]);
    }
  }
});
