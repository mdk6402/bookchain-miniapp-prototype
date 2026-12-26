const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = __dirname;
const store = new Map();
let page, app, lastToast;
global.wx = {
  getStorageSync: k => store.get(k),
  setStorageSync: (k,v) => store.set(k, JSON.parse(JSON.stringify(v))),
  removeStorageSync: k => store.delete(k),
  showToast: v => { lastToast = v.title; },
  showModal: v => v.success && v.success({confirm:true, content:''}),
  navigateTo: () => {}, navigateBack: () => {}, switchTab: () => {}
};
global.App = value => { app = value; };
global.getApp = () => app;
global.Page = value => { page = value; };
require('./app');
app.onLaunch();
function open(name) {
  page = null;
  const file = path.join(root,'pages',name,name+'.js');
  delete require.cache[require.resolve(file)];
  require(file);
  const p = {...page, data: JSON.parse(JSON.stringify(page.data || {}))};
  p.setData = value => Object.assign(p.data,value);
  return p;
}
const event = (dataset,value) => ({currentTarget:{dataset},detail:{value}});
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); console.log('PASS',name); passed++; }
  catch(e) { console.log('FAIL',name,e.message); failed++; }
}
check('首页课表展示', () => { const p=open('home'); p.onShow(); assert.equal(p.data.days.length,7); });
check('教材推荐与筛选', () => { const p=open('market'); p.onShow(); assert.equal(p.data.plans.length,2); p.input(event({field:'search'},'不存在的书')); assert.equal(p.data.shown.length,0); p.input(event({field:'search'},'')); assert.ok(p.data.shown.length); p.toggle(); });
check('发布与上下架', () => { const p=open('publish'); p.onShow(); for(const [field,value] of Object.entries({title:'测试教材',isbn:'9787040396638',price:'12',course:'高等数学'})) p.onInput(event({field},value)); p.submit(); assert.equal(lastToast,'已在本机上架一册'); const own=p.data.own.find(b=>b.title==='测试教材'); assert.ok(own); p.status(event({id:own.id})); assert.equal(p.data.own.find(b=>b.id===own.id).status,'下架'); });
check('个人画像与身份切换', () => { const p=open('mine'); p.onShow(); assert.ok(p.data.p); p.user({detail:{value:1}}); assert.ok(p.data.p); p.user({detail:{value:0}}); });
check('课程导入手动补录', () => { const p=open('import'); p.onLoad(); const n=p.data.courses.length; p.sample(event({year:'2025'})); assert.ok(p.data.courses.length>n); p.saveCourses(); assert.ok(store.get(require('./utils/e1').courseKey()).length); });
check('培养计划合并', () => { const c=require('./utils/curriculum'); const result=c.merge([{id:1,result:{major:'网络工程',year:'2025',courses:[{name:'高等数学',term:'秋1',code:'001',kind:'必修'}]}}]); assert.ok(Array.isArray(result.rows)); });
check('交接演练场景初始化与操作', () => { const d=require('./utils/e3/demo'); assert.ok(d.scenarios.length); for(const s of d.scenarios){ const state=d.seed(s); const view=d.view(state); assert.ok(view); const next=d.step(state,'未知操作','buyer'); assert.ok(next.error); } });
check('双方到达核对与逐册成交', () => {
  const D=require('./utils/e3/demo'), M=require('./utils/e3/meeting');
  const d=D.seed('多人现场'), m=d.meetings[0];
  for(const user of M.parties(m)) M.action(d,user,m.id,m.version,'到达');
  for(const user of M.parties(m)) M.action(d,user,m.id,m.version,'找到');
  const key=M.action(d,m.buyer,m.id,m.version,'出码');
  M.action(d,m.seller,m.id,m.version,'扫码',key);
  assert.equal(m.verified,'见面码');
  const before=d.sales.length;
  for(const id of m.orders) for(const user of M.parties(m)) M.action(d,user,m.id,m.version,'验书',{order:id,result:'收讫'});
  assert.equal(d.sales.length-before,m.orders.length);
});
check('课表节次与校准边界', () => {
  const C=require('./utils/columnTimetable');
  assert.deepEqual(C.periodRange('3–5节'),{start:3,end:5});
  assert.deepEqual(C.rangeFromBounds(100,300,[0,100,200,300],1),{start:2,end:3});
  assert.equal(C.columnCourses([{name:'高等数学',periods:'3-4节'}],{day:'周一',edges:[0,100],firstPeriod:1})[0].slots,'周一 3–4节');
});
check('重叠截图合并周次，保留不同周次', () => {
  const {mergeSlotText} = require('./utils/timetable');
  assert.equal(mergeSlotText('周四 8–9节（1~11周）','周四 8–10节（1–11周）','周四 8–9节（1-11周）'), '周四 8–10节（1~11周）');
  assert.equal(mergeSlotText('周二 1节（1-3周）','周二 1节（4-16周）').split('；').length,2);
});
async function checkImport() {
  const p = open('import');
  p.onLoad();
  p.updateCourses([]);
  p.setData({images:[{},{}]});
  p.recognizeImage = async image => [{name:'示例课程',code:image===p.data.images[0]?'0089':'0216',slots:'周二 3–4节'}];
  await p.processImages([0,1]);
  assert.deepStrictEqual(p.data.courses.map(c=>c.code),['0089','0216']);
  assert.ok(p.data.courses[1].ambiguous);
}
checkImport().then(()=>{passed++;console.log('PASS 截图新增课程保留序号和前导零，同名异号分开')})
  .catch(e=>{failed++;console.log('FAIL 课程序号',e.message)})
  .finally(()=>{console.log('通过',passed,'失败',failed);process.exitCode=failed?1:0;});
