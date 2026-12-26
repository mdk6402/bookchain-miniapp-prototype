const DAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const OPTIONS = Array.from({ length: 20 }, (_, i) => i + 1);
const { detectGrid } = require('../../utils/gridDetection');

Page({
  data: {
    images: [], current: 0, width: 0, height: 0, ready: false, busy: false, labelLoading: false, error: '',
    dayLabels: DAY_LABELS, firstDay: 0, columnCount: 5, columnOptions: [1, 2, 3, 4, 5, 6, 7],
    rowMode: false, firstPeriod: 1, periodOptions: OPTIONS, edges: [], autoStatus: ''
  },
  onLoad() {
    this.resultColumns = [];
    this.getOpenerEventChannel().on('init', ({ images }) => {
      this.setData({ images }, () => this.loadImage());
    });
  },
  loadImage() {
    this.setData({ ready: false, error: '', edges: [], rowMode: false, firstPeriod: 1, firstDay: 0, columnCount: 5, columnOptions: [1, 2, 3, 4, 5, 6, 7], autoStatus: '' });
    const path = this.data.images[this.data.current].path;
    wx.getImageInfo({
      src: path,
      success: info => {
        const system = wx.getSystemInfoSync();
        const width = Math.min(system.windowWidth - 32, (system.windowHeight * 0.5) * info.width / info.height);
        const height = width * info.height / info.width;
        this.setData({ width: Math.round(width), height: Math.round(height) }, () => {
          wx.createSelectorQuery().in(this).select('#calibration').fields({ node: true, size: true, rect: true }).exec(result => {
            const field = result[0];
            if (!field || !field.node) { this.setData({ error: '无法加载校准画布。' }); return; }
            this.canvas = field.node;
            this.rect = field;
            this.pixelRatio = system.pixelRatio || 1;
            const image = this.canvas.createImage();
            image.onload = () => {
              this.sourceImage = image;
              this.left = 0.08;
              this.right = 0.95;
              this.autoLocate();
            };
            image.onerror = () => this.setData({ error: '图片加载失败，请返回重新选择。' });
            image.src = path;
          });
        });
      },
      fail: () => this.setData({ error: '无法读取图片尺寸，请返回重新选择。' })
    });
  },
  autoLocate() {
    if (!this.canvas || !this.sourceImage || this.data.labelLoading) return;
    let grid = null;
    try {
      const scale = Math.min(this.pixelRatio, 1200 / Math.max(this.data.width, this.data.height));
      const width = Math.max(1, Math.round(this.data.width * scale));
      const height = Math.max(1, Math.round(this.data.height * scale));
      this.canvas.width = width;
      this.canvas.height = height;
      const ctx = this.canvas.getContext('2d');
      ctx.drawImage(this.sourceImage, 0, 0, width, height);
      grid = detectGrid(ctx.getImageData(0, 0, width, height), width, height);
    } catch (_) {
      grid = null;
    }
    if (grid) {
      this.left = grid.left;
      this.right = grid.right;
      this.setData({
        ready: true, firstDay: 0, columnCount: grid.count, columnOptions: [1, 2, 3, 4, 5, 6, 7],
        rowMode: grid.edges.length >= 2, edges: grid.edges, firstPeriod: 1, error: '',
        autoStatus: '已自动定位 ' + grid.count + ' 列' + (grid.edges.length ? '及节次边界' : '，未检测到可靠节次边界') + '。请核对首列星期和首节序号。'
      }, () => { this.draw(); this.readGridLabels(grid); });
    } else {
      this.left = 0.08;
      this.right = 0.95;
      this.setData({
        ready: true, rowMode: false, edges: [], firstDay: 0, columnCount: 5,
        columnOptions: [1, 2, 3, 4, 5, 6, 7], firstPeriod: 1, error: '',
        autoStatus: '未检测到可靠网格，请手动调整边界。'
      }, () => this.draw());
    }
  },
  async readGridLabels(grid) {
    if (!getApp().globalData.cloudReady || !wx.cloud || !wx.cloud.callFunction) return;
    this.setData({ labelLoading: true });
    try {
      const path = this.data.images[this.data.current].path;
      const info = await new Promise((resolve, reject) => wx.getImageInfo({ src: path, success: resolve, fail: reject }));
      const w = info.width;
      const h = info.height;
      this.canvas.width = 800;
      this.canvas.height = 320;
      const ctx = this.canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 800, 320);
      ctx.fillStyle = '#111111'; ctx.font = '20px sans-serif';
      ctx.fillText('A', 12, 24); ctx.fillText('B', 480, 24);
      const fit = (sx, sy, sw, sh, x, y, dw, dh) => {
        if (sw <= 0 || sh <= 0) return;
        const scale = Math.min(dw / sw, dh / sh);
        ctx.drawImage(this.sourceImage, sx, sy, sw, sh, x, y, sw * scale, sh * scale);
      };
      const headerBottom = grid.edges.length ? Math.max(grid.edges[0], 0.08) : 0.15;
      fit(grid.left * w, 0, (grid.right - grid.left) * w / grid.count, headerBottom * h, 12, 32, 440, 280);
      if (grid.edges.length >= 2) {
        fit(0, grid.edges[0] * h, grid.left * w, (grid.edges[1] - grid.edges[0]) * h, 480, 32, 300, 280);
      }
      const file = await new Promise((resolve, reject) => wx.canvasToTempFilePath({
        canvas: this.canvas, fileType: 'jpg', quality: 0.9, success: resolve, fail: reject
      }, this));
      this.draw();
      const imageBase64 = await new Promise((resolve, reject) => wx.getFileSystemManager().readFile({
        filePath: file.tempFilePath, encoding: 'base64', success: result => resolve(result.data), fail: reject
      }));
      const response = await wx.cloud.callFunction({ name: 'recognizeTimetable', data: { imageBase64, mode: 'gridLabels' } });
      const labels = response.result || {};
      if (labels.labelVersion !== 1) throw new Error('云函数未更新');
      const dayChar = (labels.firstDay || '').slice(-1).replace('天', '日');
      const index = DAY_LABELS.findIndex(day => day.slice(1) === dayChar);
      const update = {};
      if (index >= 0 && index + grid.count <= 7) {
        update.firstDay = index;
        update.columnOptions = [1, 2, 3, 4, 5, 6, 7].slice(0, 7 - index);
      }
      if (grid.edges.length && Number.isInteger(labels.firstPeriod) && labels.firstPeriod >= 1 &&
          labels.firstPeriod + grid.edges.length - 2 <= 20) update.firstPeriod = labels.firstPeriod;
      this.setData({
        ...update,
        autoStatus: '已自动定位 ' + grid.count + ' 列。' +
          (update.firstDay !== undefined ? '首列为' + DAY_LABELS[update.firstDay] + '。' : '星期表头未读出，请选择首列。') +
          (update.firstPeriod ? '首节为第 ' + update.firstPeriod + ' 节。' : '请核对首节序号。')
      });
    } catch (_) {
      this.setData({ autoStatus: '网格已定位，星期和首节标签未读出，请手动核对。' });
      this.draw();
    } finally {
      this.setData({ labelLoading: false });
    }
  },
  draw() {
    if (!this.sourceImage || !this.canvas) return;
    const { width, height, columnCount, edges } = this.data;
    this.canvas.width = Math.round(width * this.pixelRatio);
    this.canvas.height = Math.round(height * this.pixelRatio);
    const ctx = this.canvas.getContext('2d');
    ctx.scale(this.pixelRatio, this.pixelRatio);
    ctx.drawImage(this.sourceImage, 0, 0, width, height);
    ctx.strokeStyle = '#17865b';
    ctx.lineWidth = 2;
    for (let i = 0; i <= columnCount; i++) {
      const x = (this.left + (this.right - this.left) * i / columnCount) * width;
      ctx.setLineDash(i === 0 || i === columnCount ? [] : [4, 4]);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      if (i === 0 || i === columnCount) {
        ctx.fillStyle = '#17865b';
        ctx.fillRect(x - 5, height / 2 - 12, 10, 24);
      }
    }
    ctx.strokeStyle = '#f08024';
    ctx.setLineDash([]);
    edges.forEach(edge => {
      ctx.beginPath(); ctx.moveTo(this.left * width, edge * height); ctx.lineTo(this.right * width, edge * height); ctx.stroke();
    });
  },
  point(event) {
    const touch = (event.changedTouches || event.touches || [])[0];
    if (!touch) return null;
    return {
      x: Number.isFinite(touch.x) ? touch.x : touch.clientX - this.rect.left,
      y: Number.isFinite(touch.y) ? touch.y : touch.clientY - this.rect.top
    };
  },
  touchStart(event) {
    if (!this.data.ready || this.data.busy || this.data.labelLoading) return;
    const p = this.point(event);
    if (!p) return;
    const x = p.x / this.data.width;
    const dl = Math.abs(x - this.left);
    const dr = Math.abs(x - this.right);
    this.drag = Math.min(dl, dr) * this.data.width < 24 ? (dl < dr ? 'left' : 'right') : '';
    if (!this.drag && this.data.rowMode) {
      const index = this.data.edges.findIndex(edge => Math.abs(edge * this.data.height - p.y) < 10);
      if (index >= 0) this.drag = 'edge:' + index;
    }
    this.moved = false;
  },
  touchMove(event) {
    if (!this.drag) return;
    const p = this.point(event);
    if (!p) return;
    if (this.drag.indexOf('edge:') === 0) {
      const index = Number(this.drag.slice(5));
      const edges = this.data.edges.slice();
      const lower = index ? edges[index - 1] + 0.008 : 0;
      const upper = index < edges.length - 1 ? edges[index + 1] - 0.008 : 1;
      edges[index] = Math.max(lower, Math.min(upper, p.y / this.data.height));
      this.setData({ edges }, () => this.draw());
    } else {
      const x = Math.max(0, Math.min(1, p.x / this.data.width));
      if (this.drag === 'left') this.left = Math.max(0, Math.min(x, this.right - 0.08));
      else this.right = Math.min(1, Math.max(x, this.left + 0.08));
      this.draw();
    }
    this.moved = true;
  },
  touchEnd(event) {
    const drag = this.drag;
    this.drag = '';
    if (drag || this.moved || !this.data.rowMode || !this.data.ready) return;
    const p = this.point(event);
    if (!p) return;
    const edge = Math.max(0, Math.min(1, p.y / this.data.height));
    const edges = this.data.edges;
    if (edges.length && edge - edges[edges.length - 1] < 0.008) {
      this.setData({ error: '请从上到下选择不同的边界。' }); return;
    }
    if (edges.length >= 21 || this.data.firstPeriod + edges.length - 1 > 20) {
      this.setData({ error: '节次超出范围。' }); return;
    }
    this.setData({ edges: edges.concat(edge), error: '' }, () => this.draw());
  },
  changeDay(e) {
    const firstDay = Number(e.detail.value);
    const columnOptions = [1, 2, 3, 4, 5, 6, 7].filter(n => n <= 7 - firstDay);
    this.setData({ firstDay, columnOptions, columnCount: Math.min(this.data.columnCount, columnOptions.length) }, () => this.draw());
  },
  changeCount(e) { this.setData({ columnCount: Number(e.detail.value) + 1 }, () => this.draw()); },
  changePeriod(e) { this.setData({ firstPeriod: Number(e.detail.value) + 1, edges: [] }, () => this.draw()); },
  toggleRows(e) { this.setData({ rowMode: e.detail.value, edges: [], error: '' }, () => this.draw()); },
  undoEdge() { this.setData({ edges: this.data.edges.slice(0, -1), error: '' }, () => this.draw()); },
  clearEdges() { this.setData({ edges: [], error: '' }, () => this.draw()); },
  async confirmImage() {
    const { ready, busy, rowMode, edges, firstPeriod, firstDay, columnCount } = this.data;
    if (!ready || busy || this.data.labelLoading) return;
    if (rowMode && edges.length < 2) { this.setData({ error: '请至少选择一节的顶线和底线。' }); return; }
    this.setData({ busy: true, error: '' });
    const columns = [];
    try {
      const image = this.sourceImage;
      const info = await new Promise((resolve, reject) => wx.getImageInfo({ src: this.data.images[this.data.current].path, success: resolve, fail: reject }));
      const y0 = rowMode ? edges[0] : 0;
      const y1 = rowMode ? edges[edges.length - 1] : 1;
      for (let i = 0; i < columnCount; i++) {
        const x0 = this.left + (this.right - this.left) * i / columnCount;
        const x1 = this.left + (this.right - this.left) * (i + 1) / columnCount;
        const sx = Math.round(x0 * info.width);
        const sy = Math.round(y0 * info.height);
        const sw = Math.round(x1 * info.width) - sx;
        const sh = Math.round(y1 * info.height) - sy;
        const scale = Math.min(1, 1800 / Math.max(sw, sh));
        this.canvas.width = Math.max(1, Math.round(sw * scale));
        this.canvas.height = Math.max(1, Math.round(sh * scale));
        this.canvas.getContext('2d').drawImage(image, sx, sy, sw, sh, 0, 0, this.canvas.width, this.canvas.height);
        const file = await new Promise((resolve, reject) => wx.canvasToTempFilePath({
          canvas: this.canvas, fileType: 'jpg', quality: 0.85, success: resolve, fail: reject
        }, this));
        columns.push({
          path: file.tempFilePath, day: DAY_LABELS[firstDay + i], firstPeriod,
          edges: rowMode ? edges.map(edge => (edge - y0) / (y1 - y0)) : []
        });
      }
      this.resultColumns.push(...columns);
      if (this.data.current + 1 < this.data.images.length) {
        this.setData({ current: this.data.current + 1, busy: false }, () => this.loadImage());
      } else {
        this.getOpenerEventChannel().emit('calibrated', { columns: this.resultColumns });
        wx.navigateBack();
      }
    } catch (error) {
      this.draw();
      this.setData({ busy: false, error: '截图裁切失败，请重试。' });
    }
  }
});
