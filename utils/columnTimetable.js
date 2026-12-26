function periodRange(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(?:第\s*)?(\d{1,2})(?:\s*[-–—~～至]\s*(\d{1,2}))?\s*节?$/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2] || match[1]);
  return start >= 1 && end >= start && end <= 20 ? { start, end } : null;
}

function rangeFromBounds(top, bottom, edges, firstPeriod) {
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || bottom <= top || !Array.isArray(edges) || edges.length < 2) return null;
  const rows = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const overlap = Math.min(bottom, edges[i + 1]) - Math.max(top, edges[i]);
    if (overlap > 0 && overlap / (edges[i + 1] - edges[i]) >= 0.5) rows.push(firstPeriod + i);
  }
  if (!rows.length || rows[rows.length - 1] > 20) return null;
  return { start: rows[0], end: rows[rows.length - 1] };
}

function columnCourses(items, column) {
  return items.filter(item => item && typeof item.name === 'string' && item.name.trim()).map(item => {
    const printed = periodRange(item.periods);
    const positioned = rangeFromBounds(item.top, item.bottom, column.edges, column.firstPeriod);
    const mismatch = printed && positioned && (printed.start !== positioned.start || printed.end !== positioned.end);
    const range = printed || positioned;
    const weeks = typeof item.weeks === 'string' && /^[\d一二三四五六七八九十单双周、,，~～–—至\-\s]+$/.test(item.weeks) && item.weeks.includes('周') ? item.weeks : '';
    const slots = column.day + (range ? ' ' + range.start + (range.end === range.start ? '' : '–' + range.end) + '节' : '') + (weeks ? '（' + weeks + '）' : '');
    return { name: item.name.trim(), code: typeof item.code === 'string' ? item.code.trim() : '', slots, review: Boolean(mismatch || !range) };
  });
}

module.exports = { periodRange, rangeFromBounds, columnCourses };
