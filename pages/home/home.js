const E=require('../../utils/e1')
const {portrait}=require('../../utils/portrait')
const DAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const DAY_NUMBERS = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6 };
const { mergeSlotText } = require('../../utils/timetable');
function parsePeriods(segment) {
  const ranges = [];
  const pattern = /(?:第\s*)?(\d{1,2}(?:\s*[-–—~～至、,，]\s*\d{1,2})*)\s*节/g;
  // Some imports omit “节” after an explicit period range.
  if (!pattern.test(segment)) {
    const bare = segment.match(/^\s*[：:，,（(]*\s*(?:第\s*)?(\d{1,2}(?:\s*[-–—~～至、,，]\s*\d{1,2})*)(?=\s*(?:$|[）)；;（(]))/);
    if (!bare) return ranges;
    segment = segment.replace(bare[1], bare[1] + '节');
  }
  pattern.lastIndex = 0;
  let match;
  while ((match = pattern.exec(segment)) !== null) {
    const parts = match[1].split(/[、,，]/);
    const current = [];
    parts.forEach(part => {
      const numbers = part.trim().split(/\s*[-–—~～至]\s*/).map(Number);
      const start = numbers[0];
      const end = numbers[1] || start;
      if (start < 1 || end < start || end > 20) return;
      current.push({ start, end });
    });
    current.sort((a, b) => a.start - b.start);
    const merged = [];
    current.forEach(range => {
      const last = merged[merged.length - 1];
      if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
      else merged.push(range);
    });
    const weekMatch = segment.slice(pattern.lastIndex).match(/^\s*(?:[（(]([^（）()]*周[^（）()]*)[）)]|([\d一二三四五六七八九十单双]+(?:\s*[-–—~～至]\s*[\d一二三四五六七八九十]+)?\s*周))/);
    const weekKey = weekMatch ? (weekMatch[1] || weekMatch[2]).replace(/\s/g, '') : '';
    ranges.push(...merged.map(range => ({ ...range, weekKey })));
  }
  return ranges;
}

function buildTimetable(courses) {
  const days = DAYS.map(label => ({ label, blocks: [] }));
  const unplaced = [];
  let maxPeriod = 12;
  courses.forEach((course, index) => {
    const name = (course.name || '未命名课程').trim();
    const slots = typeof course.slots === 'string' ? course.slots
      : Array.isArray(course.slots) ? course.slots.filter(item => typeof item === 'string').join('；') : '';
    const dayPattern = /(?:周|星期|礼拜)([一二三四五六日天1-7](?:\s*[、,，及和与]\s*(?:(?:周|星期|礼拜))?[一二三四五六日天1-7])*)/g;
    const matches = [];
    let match;
    while ((match = dayPattern.exec(slots)) !== null) matches.push(match);
    let placed = false;
    matches.forEach((dayMatch, dayIndex) => {
      const segment = slots.slice(dayMatch.index + dayMatch[0].length, dayIndex + 1 < matches.length ? matches[dayIndex + 1].index : slots.length);
      const ranges = parsePeriods(segment);
      const dayNumbers = dayMatch[1].split(/\s*[、,，及和与]\s*/).map(label => DAY_NUMBERS[label.replace(/^(?:周|星期|礼拜)/, '')]);
      dayNumbers.forEach((day, dayOffset) => {
        ranges.forEach(({ start, end, weekKey }, rangeIndex) => {
          days[day].blocks.push({
            key: [index, dayIndex, dayOffset, rangeIndex].join('-'),
            courseIdentity: JSON.stringify([name, course.code || '']),
            sourceIndices: [index],
            multipleCodes: false,
            name, slots, start, end, weekKey,
            weekLabels: weekKey ? [weekKey] : [],
            hasUnknownWeek: !weekKey,
            period: start === end ? start + '节' : start + '–' + end + '节',
            color: index % 5
          });
          maxPeriod = Math.max(maxPeriod, end);
          placed = true;
        });
      });
    });
    if (!placed) unplaced.push({ name, slots: slots || '暂无节次' });
  });

  days.forEach(day => {
    const sorted = day.blocks.slice().sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    sorted.forEach(block => {
      // Overlapping occurrences of the same title occupy one visual block.
      // Their original week descriptions remain in the course details.
      const overlappingTitle = merged.find(item => item.name.replace(/\s/g, '') === block.name.replace(/\s/g, '') &&
        block.start <= item.end && item.start <= block.end);
      const previous = overlappingTitle || merged.find(item => item.courseIdentity === block.courseIdentity &&
        item.weekKey !== null && item.weekKey === block.weekKey && block.start <= item.end + 1);
      if (previous) {
        if (previous.courseIdentity !== block.courseIdentity) previous.multipleCodes = true;
        previous.multipleCodes = previous.multipleCodes || block.multipleCodes;
        previous.sourceIndices = Array.from(new Set(previous.sourceIndices.concat(block.sourceIndices)));
        if (previous.weekKey !== block.weekKey) previous.weekKey = null;
        block.weekLabels.forEach(label => {
          const normalized = value => value.replace(/[-–—~～至]/g, '-');
          if (!previous.weekLabels.some(existing => normalized(existing) === normalized(label))) previous.weekLabels.push(label);
        });
        previous.hasUnknownWeek = previous.hasUnknownWeek || block.hasUnknownWeek;
        previous.end = Math.max(previous.end, block.end);
        previous.period = previous.start === previous.end ? previous.start + '节' : previous.start + '–' + previous.end + '节';
        previous.slots = mergeSlotText(previous.slots, block.slots);
      } else {
        merged.push(block);
      }
    });
    day.blocks = merged;
    let group = [];
    let groupEnd = 0;
    const finishGroup = () => {
      const laneEnds = [];
      group.forEach(block => {
        let lane = laneEnds.findIndex(end => end < block.start);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = block.end;
        block.lane = lane;
      });
      group.forEach(block => {
        block.left = 100 * block.lane / laneEnds.length;
        block.width = 100 / laneEnds.length;
      });
      group = [];
    };
    merged.forEach(block => {
      if (group.length && block.start > groupEnd) finishGroup();
      group.push(block);
      groupEnd = Math.max(...group.map(item => item.end));
    });
    if (group.length) finishGroup();
  });

  days.forEach(day => day.blocks.forEach(block => {
    block.top = (block.start - 1) * 58;
    block.height = (block.end - block.start + 1) * 58;
    block.compact = block.start === block.end;
    const weekParts = block.weekLabels.slice();
    if (block.hasUnknownWeek) weekParts.push('未注明');
    block.weekText = weekParts.join('、');
  }));
  const periods = Array.from({ length: maxPeriod }, (_, i) => i + 1);
  return { days, periods, gridHeight: maxPeriod * 58, unplaced };
}

Page({
  data: { courses: [], days: [], periods: [], gridHeight: 0, unplaced: [] },
  onShow() {
    const courses=E.schedule()
    const db=E.load(),p=db.people[E.who()]
    this.setData({courses,hasPlan:!!p.track,custom:!!db.catalog,profile:portrait(p,courses,E.audit(courses,p,db.catalog||E.mock)),...buildTimetable(courses)})
  },
  showImport() { wx.navigateTo({ url: '/pages/import/import' }); },
  showCourse(e) {
    const blocks = [].concat(...this.data.days.map(day => day.blocks));
    const block = blocks.find(item => item.key === e.currentTarget.dataset.key);
    if (!block) return;
    if (block.multipleCodes) {
      wx.showModal({
        title: block.name,
        content: '同一时间存在多条同名记录，已合并展示。请在导入页核对课程序号和节次。',
        confirmText: '去核对', cancelText: '关闭',
        success: result => { if (result.confirm) this.showImport(); }
      });
      return;
    }
    wx.showModal({
      title: block.name, content: block.slots, confirmText: '修改节次', cancelText: '关闭',
      success: result => {
        if (!result.confirm) return;
        wx.showModal({
          title: '修改完整上课节次', editable: true, content: block.slots,
          placeholderText: '例如：周一 3–4节；周二 8–9节',
          success: edit => {
            if (!edit.confirm || !edit.content.trim()) return;
            const slots = edit.content.trim();
            const courses = this.data.courses.slice();
            const index = courses.findIndex(course => JSON.stringify([(course.name || '未命名课程').trim(), course.code || '']) === block.courseIdentity);
            if (index < 0) return;
            const test = buildTimetable([{ ...courses[index], slots }]);
            if (!test.days.some(day => day.blocks.length)) {
              wx.showToast({ title: '请填写星期和节次', icon: 'none' }); return;
            }
            courses[index] = { ...courses[index], slots, review: false };
            const updated = courses.filter((course, i) => i === index ||
              JSON.stringify([(course.name || '未命名课程').trim(), course.code || '']) !== block.courseIdentity);
            wx.setStorageSync(E.courseKey(), updated);
            this.onShow();
            wx.showToast({ title: '节次已更新', icon: 'success' });
          }
        });
      }
    });
  }
});
