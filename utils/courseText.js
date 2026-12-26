// 仅处理表格序号和版式。保留 3D、3.5、C++、D1、模块号及英文单词间的空格。
function cleanName(value) {
  return String(value||'').trim()
    .replace(/^(?:[0-9０-９]{1,3}[.．、]|[（(][0-9０-９]{1,3}[）)])\s*(?=[^\s0-9０-９])/u,'')
    .replace(/\s+/g,' ')
    .replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fffA-Za-z0-9（(])/g,'$1')
    .replace(/([A-Za-z0-9）)]) +(?=[\u3400-\u9fff])/g,'$1')
    .trim()
}
function nameKey(value) {
  return cleanName(value).replace(/（/g,'(').replace(/）/g,')')
    .replace(/[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]/g,c=>['I','II','III','IV','V','VI','VII','VIII','IX','X'][c.charCodeAt(0)-0x2160])
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0))
}
function cleanCode(value) {
  return String(value||'').trim().replace(/\s/g,'')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0))
}
module.exports={cleanName,nameKey,cleanCode}
