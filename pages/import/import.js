const E=require('../../utils/e1')
const P=require('../../utils/portrait')
const { mergeSlotText } = require('../../utils/timetable');
const { columnCourses } = require('../../utils/columnTimetable');

const {nameKey}=require('../../utils/courseText')
function mergeCourses(existing, incoming, refreshedIds = new Set(), replaceExisting = true) {
  const courses = existing.map(course => ({ ...course }));
  incoming.forEach(item => {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) return;
    const name = item.name.trim();
    const code = typeof item.code === 'string' ? item.code.trim() : '';
    const related = courses.filter(c => nameKey(c.name)===nameKey(name))
    const matches = related.filter(course => !code || !course.code || course.code === code);
    const slots = typeof item.slots === 'string' ? item.slots.trim() : '';
    if (matches.length === 1) {
      const course = matches[0];
      course.origin=course.planCode?'培养计划 + 截图':'截图补充';
      if (replaceExisting && !refreshedIds.has(course.id) && /\d{1,2}\s*节/.test(slots)) {
        const previousSlots = course.slots || '';
        course.slots = mergeSlotText(slots);
        if (previousSlots !== course.slots) {
          course.previousSlots = previousSlots;
          course.review = true;
        }
        refreshedIds.add(course.id);
      } else {
        course.slots = mergeSlotText(course.slots, slots);
      }
      if (!course.code) course.code = code;
      course.review = Boolean(course.review || item.review);
    } else {
      let id = courses.length;
      while (courses.some(course => course.id === 'import_' + id)) id++;
      const newId = 'import_' + id;
      courses.push({ id: newId, name, code, origin:'截图补充', slots: mergeSlotText(slots), ambiguous:related.length>0, review: Boolean(item.review || related.length) });
      refreshedIds.add(newId);
    }
  });
  return courses;
}

function flagRepeatedDays(courses) {
  return courses.map(course => {
    const seen = new Map();
    let repeated = false;
    String(course.slots || '').split(/[；;]/).forEach(part => {
      const match = part.trim().match(/^周([一二三四五六日])\s*(\d{1,2})(?:\s*[-–—~～至]\s*(\d{1,2}))?\s*节/);
      if (!match) return;
      const period = match[2] + '-' + (match[3] || match[2]);
      if (seen.has(period) && seen.get(period) !== match[1]) repeated = true;
      seen.set(period, match[1]);
    });
    return { ...course, repeatedDayReview: repeated };
  });
}

Page({
  data: { courses: [], images: [], isRecognizing: false, progress: '', recognizeError: '',
    versions:P.versions, termLabels:P.termLabels, preview:{}, candidates:[], supplemental:false },
  onLoad() {
    this.refreshedIds = new Set()
    const db=E.load(), p=db.people[E.who()]
    this.catalog=db.catalog||E.mock
    this.original=p
    this.saved=E.schedule()
    this.active=(p.bound||p.track)?P.period(p):''
    const now=new Date()
    const year=p.year||String(now.getFullYear()-(now.getMonth()<8?1:0))
    const showDefault=!p.track && !p.bound && (!p.major || p.major==="网络工程")
    const draft={...p,track:showDefault?'all':p.track,major:showDefault?'网络工程':p.major,
      year:showDefault?year:p.year,term:showDefault?P.suggest(year):p.term}
    this.refresh(draft,this.saved.map((c,i)=>({...c,id:'saved_'+i})))
    this.setData({custom:!!db.catalog,supplemental:false,images:[],recognizeError:'',progress:'',isRecognizing:false})
  },
  refresh(draft,courses) {
    const candidates=P.candidates(draft,courses)
    const audit=E.audit(courses,draft,this.catalog)
    this.setData({draft,courses,candidates,versions:draft.customPlan?P.versions:P.versions.slice(0,4),versionIndex:P.tracks.indexOf(draft.track),
      termIndex:E.terms.indexOf(draft.term),preview:P.portrait(draft,courses,audit),
      canAdd:candidates.some(c=>!c.selected&&!c.optional&&!c.completed)})
  },
  updateCourses(courses) {this.refresh(this.data.draft,courses)},
  openUpload(e) {
    if(this.data.isRecognizing) return
    const existing=e.currentTarget.dataset.edit && this.data.draft.customPlan
    wx.navigateTo({
      url:'/pages/curriculum/curriculum',
      events:{recognized:plan=>{this.incoming=plan}},
      success:r=>{if(existing)r.eventChannel.emit('edit',existing)}
    })
  },
  onShow(){
    if(!this.incoming) return
    const customPlan=this.incoming
    this.incoming=null
    const {major,year}=customPlan
    const draft=this.data.draft
    const term=draft.track==='custom' && year===draft.year?draft.term:P.suggest(year)
    this.switchDraft({...draft,customPlan,track:'custom',major,year,term},true)
  },
  changePlan(e) {
    if (this.data.isRecognizing) return
    const field=e.currentTarget.dataset.field
    const v=e.detail.value
    const next={...this.data.draft}
    if (field==='version') {
      next.track=P.tracks[v]
      if(next.track==='custom') {
        next.major=next.customPlan.major
        next.year=next.customPlan.year
        next.term=P.suggest(next.year)
      } else next.major=next.track?'网络工程':this.original.major
      if (next.track && !next.year) {
        const now=new Date()
        next.year=String(now.getFullYear()-(now.getMonth()<8?1:0))
        next.term=P.suggest(next.year)
      }
    }
    if (field==='year') {
      next.year=String(v).slice(0,4)
      next.term=P.suggest(next.year)
    }
    if (field==='term') next.term=E.terms[v]
    this.switchDraft(next)
  },
  switchDraft(next,received=false) {
    const current=P.period(this.data.draft)
    const target=P.period(next)
    if (target===current) return this.refresh(next,this.data.courses)
    // 原先没有计划的旧课表可在首次绑定时归入选定学期。
    const prior=this.original.history||{}
    const restore=target===this.active?this.saved:prior[target]
    if (!this.active && !restore && !this.data.courses.some(c=>c.planCode)) return this.refresh(next,this.data.courses)
    const apply=()=>{
      this.refreshedIds=new Set()
      this.setData({images:[],recognizeError:'',progress:''})
      this.refresh(next,(restore||[]).map((c,i)=>({...c,id:'saved_'+i})))
    }
    if (!this.data.courses.length && !this.data.images.length) return apply()
    wx.showModal({title:'切换方案或学期？',content:'已保存的其他课表会保留。切换将放弃当前未保存的选课和课表截图。取消后仍可从方案列表选用新计划。',
      success:r=>{if(r.confirm) apply();else this.refresh(received?{...this.data.draft,customPlan:next.customPlan}:this.data.draft,this.data.courses)}})
  },
  selectPlan(e) {
    if (this.data.isRecognizing) return
    const {courses,candidates}=this.data
    const code=e.currentTarget.dataset.code
    if (!code) {
      const add=candidates.filter(c=>!c.selected&&!c.optional&&!c.completed)
      return this.updateCourses(courses.concat(add.map(P.fromPlan)))
    }
    const row=candidates.find(c=>c.code===code)
    if (!row) return
    if (!row.selected) return this.updateCourses(courses.concat(P.fromPlan(row)))
    const matches=courses.filter(c=>nameKey(c.name)===nameKey(row.name))
    const remove=()=>this.updateCourses(courses.filter(c=>!matches.includes(c)))
    if (matches.some(c=>!c.planCode || c.slots || c.section || c.code || c.teacher)) {
      wx.showModal({title:'从本期清单移除？',content:'将移除「'+row.name+'」及其已填的班级和节次，计划原文仍保留。',success:r=>{if(r.confirm)remove()}})
    } else remove()
  },
  showSupplement(){this.setData({supplemental:!this.data.supplemental})},
  details(e) {
    if(this.data.isRecognizing) return
    const {id,field}=e.currentTarget.dataset
    const row=this.data.courses.find(c=>c.id===id)
    wx.showModal({title:field==='teacher'?'任课教师':'课程序号',content:row[field]||'',editable:true,
      success:r=>{if(r.confirm)this.updateCourses(this.data.courses.map(c=>c.id===id?{...c,[field]:r.content.trim(),ambiguous:field==="code"?false:!!c.ambiguous}:c))}})
  },
  sample(e) {
    if (this.data.courses.length) return
    const first=e.currentTarget.dataset.year==='2025'
    const names=first?require('../../utils/e1').titles:['计算机网络','互联网协议分析','离散数学','操作系统']
    this.updateCourses(names.map((name,i)=>({
      id:'demo_'+i,origin:'模拟课表',name,code:'',section:first && !i?'01':'',
      slots:'周'+'一二三四'[i]+' 1-2节'
    })))
  },
  manual() {
    wx.showModal({title:'手填课程',editable:true,placeholderText:'课程名称',success:r=>{
      if (r.confirm && r.content.trim()) this.updateCourses(this.data.courses.concat({
        id:'manual_'+Date.now(),origin:'手填',name:r.content.trim(),slots:'',code:''
      }))
    }})
  },
  section(e) {
    if(this.data.isRecognizing) return
    const id=e.currentTarget.dataset.id
    wx.showModal({title:'教学班',editable:true,placeholderText:'如 01，清空可撤销',success:r=>{
      if (r.confirm) this.updateCourses(this.data.courses.map(c=>c.id===id?{...c,section:r.content.trim()}:c))
    }})
  },
  chooseImage() {
    if (this.data.isRecognizing) return;
    wx.chooseMedia({
      count: 9,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: ({ tempFiles }) => {
        const selected = tempFiles.map(file => ({ path: file.tempFilePath }));
        if (!selected.length) return;
        wx.navigateTo({
          url: '/pages/calibrate/calibrate',
          events: { calibrated: ({ columns }) => this.addColumns(columns) },
          success: result => result.eventChannel.emit('init', { images: selected })
        });
      }
    });
  },
  addColumns(columns) {
    const start = this.data.images.length;
    const images = columns.map((column, index) => ({
      ...column, id: start + index, status: '等待识别', retryable: true
    }));
    this.setData({ images: this.data.images.concat(images), recognizeError: '' });
    this.processImages(images.map((_, index) => start + index));
  },
  async recognizeImage(column) {
    if (!getApp().globalData.cloudReady || !wx.cloud || !wx.cloud.callFunction) {
      throw new Error(getApp().globalData.cloudInitError || '请先配置可用的 CloudBase 环境。');
    }
    const imageBase64 = await new Promise((resolve, reject) => {
      wx.getFileSystemManager().readFile({
        filePath: column.path, encoding: 'base64',
        success: result => resolve(result.data),
        fail: reject
      });
    });
    if (imageBase64.length > 4 * 1024 * 1024) throw new Error('截图超过 3 MB，请裁剪后重试。');
    const response = await wx.cloud.callFunction({ name: 'recognizeTimetable', data: { imageBase64, mode: 'column' } });
    const result = response.result || {};
    if (result.ok === false) throw new Error(result.error || '识别失败，请稍后重试。');
    if (result.columnVersion !== 1) throw new Error('请先更新云端 recognizeTimetable 云函数。');
    if (!Array.isArray(result.courses)) throw new Error('课程识别结果格式异常。');
    return columnCourses(result.courses, column);
  },
  async processImages(indices) {
    if (this.data.isRecognizing || !indices.length) return;
    this.setData({ isRecognizing: true, recognizeError: '' });
    let failed = 0;
    for (let position = 0; position < indices.length; position++) {
      const index = indices[position];
      const images = this.data.images.slice();
      images[index] = { ...images[index], status: '正在识别', retryable: false };
      this.setData({ images, progress: '正在识别 ' + (position + 1) + ' / ' + indices.length });
      try {
        const incoming = await this.recognizeImage(images[index]);
        const courses = mergeCourses(this.data.courses, incoming, this.refreshedIds, true);
        const updated = this.data.images.slice();
        updated[index] = { ...updated[index], status: '识别完成', retryable: false };
        this.setData({images:updated});
        this.updateCourses(courses);
      } catch (error) {
        failed++;
        const message = error.message || error.errMsg || '识别失败';
        const updated = this.data.images.slice();
        updated[index] = { ...updated[index], status: message, retryable: true };
        this.setData({ images: updated });
      }
    }
    this.setData({
      courses: flagRepeatedDays(this.data.courses), isRecognizing: false, progress: '',
      recognizeError: failed ? failed + ' 列识别失败，可单独重试。' : ''
    });
  },
  retryImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (this.data.images[index] && this.data.images[index].retryable) this.processImages([index]);
  },
  previewImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    wx.previewImage({ current: this.data.images[index].path, urls: this.data.images.map(image => image.path) });
  },
  removeCourse(e) {
    if (this.data.isRecognizing) return;
    const courses = this.data.courses.filter(item => item.id !== e.currentTarget.dataset.id);
    this.updateCourses(courses);
  },
  editCourse(e) {
    if (this.data.isRecognizing) return;
    const { id, field } = e.currentTarget.dataset;
    const course = this.data.courses.find(item => item.id === id);
    if (!course) return;
    const isName = field === 'name';
    wx.showModal({
      title: isName ? '修改课程名称' : '修改上课节次',
      editable: true,
      content: Array.isArray(course[field]) ? course[field].join('；') : (course[field] || ''),
      placeholderText: isName ? '课程名称' : '例如：周一 1–2 节',
      success: result => {
        if (!result.confirm || !result.content.trim()) return;
        const courses = this.data.courses.map(item => item.id === id
          ? { ...item, ...(isName && result.content.trim()!==item.name ? {section:"",planCode:"",displayPlanCode:"",code:"",teacher:"",origin:"手动修正"}:{}), [field]: result.content.trim(), review: field === 'slots' ? false : item.review } : item);
        this.updateCourses(flagRepeatedDays(courses));
      }
    });
  },
  saveCourses() {
    if (this.data.isRecognizing) return;
    const needsReview = this.data.courses.some(course => course.review || course.repeatedDayReview);
    const failed = this.data.images.some(image => image.retryable);
    if (needsReview || failed) {
      wx.showModal({
        title: '确认课程清单',
        content: failed ? '部分列识别失败，部分课程可能缺少节次。请检查清单后确认保存。' : '请核对同名课程、课程序号、星期和节次，确认后再保存。',
        success: result => { if (result.confirm) this.persistCourses(); }
      });
      return;
    }
    this.persistCourses();
  },
  persistCourses() {
    const courses = this.data.courses.map(({ previousSlots, ambiguous, repeatedDayReview, ...course }) => ({ ...course, review: false }));
    const db=E.load(),p=db.people[E.who()]
    const {major,year,track,term,customPlan}=this.data.draft
    if(customPlan) p.customPlan=track==='custom'?{...customPlan,year,major}:customPlan
    const target=P.period(this.data.draft)
    const history={...(p.history||{})}
    if (this.active && target!==this.active && this.saved.length) history[this.active]=this.saved
    delete history[target]
    Object.assign(p,{major,year,track,term,history,bound:true})
    wx.setStorageSync(E.courseKey(),courses)
    E.save(db)
    wx.showToast({ title: '课程与画像已保存', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 500);
  }
});
