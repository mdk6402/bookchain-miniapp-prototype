const DAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const DAY_INDEX = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6 };

function mergeRanges(ranges) {
  const result = [];
  ranges.slice().sort((a, b) => a.start - b.start || a.end - b.end).forEach(range => {
    const last = result[result.length - 1];
    if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else result.push({ start: range.start, end: range.end });
  });
  return result;
}

function mergeSlotText(...values) {
  const groups = new Map();
  const entries = [];
  values.forEach(value => {
    const text = Array.isArray(value) ? value.join('；') : (typeof value === 'string' ? value : '');
    text.split(/[；;]/).map(part => part.trim()).filter(Boolean).forEach(part => {
      const match = part.match(/^(?:周|星期|礼拜)([一二三四五六日天1-7])\s*(?:第\s*)?(\d{1,2})(?:\s*[-–—~～至]\s*(\d{1,2}))?\s*节\s*((?:[（(][^（）()]*周[^（）()]*[）)])?)$/);
      if (!match) {
        if (!entries.some(entry => entry.raw === part)) entries.push({ raw: part });
        return;
      }
      const day = DAY_INDEX[match[1]];
      const start = Number(match[2]);
      const end = Number(match[3] || match[2]);
      if (start < 1 || end < start || end > 20) {
        if (!entries.some(entry => entry.raw === part)) entries.push({ raw: part });
        return;
      }
      const suffix = match[4].replace(/\s/g, '').replace(/\(/g, '（').replace(/\)/g, '）');
      // 不同截图可能用不同连接符表示同一周次，显示时保留首次识别的写法。
      const key = day + '|' + suffix.replace(/(\d)[–—~～至](?=\d)/g, '$1-');
      if (!groups.has(key)) {
        const group = { day, suffix, ranges: [] };
        groups.set(key, group);
        entries.push(group);
      }
      groups.get(key).ranges.push({ start, end });
    });
  });
  return entries.map(entry => {
    if (entry.raw) return entry.raw;
    return mergeRanges(entry.ranges).map(({ start, end }) =>
      DAY_LABELS[entry.day] + ' ' + start + (end === start ? '' : '–' + end) + '节' + entry.suffix
    ).join('；');
  }).join('；');
}

module.exports = { mergeRanges, mergeSlotText };
