const get = id => document.getElementById(id);
const modes = { update:'修改正式条件',preview:'假设查询',query:'筛选车辆',lookup:'查询车辆资料',
  promotion:'咨询优惠',keep:'保留条件',clarify:'请求澄清',undo:'撤回修改',accept:'接受方案',reject:'取消方案' };
const time = new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
let selected = null;
let requestVersion = 0;

function el(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!==undefined) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
async function api(path,options) {
  const response=await fetch('/api/admin/'+path,options);
  const data=await response.json();
  if(!response.ok) throw Object.assign(Error(data.error),{status:response.status});
  return data;
}
function status(text='') { get('status').textContent=text; }
function showLogin() {
  requestVersion++;
  selected=null;
  get('dashboard').hidden=true;
  get('signout').hidden=true;
  get('gate').hidden=false;
  get('sessions').replaceChildren();
  get('turns').replaceChildren();
}
function showError(error) {
  if(error.status===401) showLogin();
  status(error.message || '暂时无法连接。');
}
function message(label,text,cls) {
  const block=el('div',undefined,'message '+cls);
  block.append(el('span',label,'role'),el('p',text,'bubble'));
  return block;
}
function renderTurn(turn,index,last) {
  const article=el('article',undefined,'audit-turn');
  const title=el('div',undefined,'audit-heading');
  title.append(el('h3','第 '+(index+1)+' 轮 · '+(modes[turn.kind]??turn.kind)),el('span',time.format(turn.recordedAt),'sub'));
  article.append(title,message('顾客',turn.text,'customer'),message('助手',turn.reply,'assistant'));
  if(turn.interest) {
    article.append(el('p','兴趣信号：'+turn.interest.event+(turn.interest.vehicle?' · '+turn.interest.vehicle:''),'audit-signal'));
  }
  const details=el('details',undefined,'trace-box');
  details.open=last;
  details.append(el('summary','查看运行日志'));
  const analysis=turn.analysis ?? {};
  details.append(el('p','执行路径：'+turn.mode,'sub'));
  if(analysis.routeNote) details.append(el('p',analysis.routeNote,'sub'));
  if(analysis.basis) details.append(el('p','模型给出的判断依据：'+analysis.basis));
  if(turn.evidence?.length) {
    details.append(el('p',(analysis.evidenceSource??'系统提取的原话片段')+'：'+
      turn.evidence.map(item=>'「'+item.text+'」 '+item.label).join('；')));
  }
  if(analysis.output) {
    const raw=el('details',undefined,'raw-model');
    raw.append(el('summary','模型实际输出'),el('pre',analysis.output));
    details.append(raw);
  } else {
    details.append(el('p',analysis.provider?'本轮未取得可记录的模型输出。':'本轮由系统直接处理，未调用模型。','sub'));
  }
  for(const query of turn.queries ?? []) {
    details.append(el('h4',query.label+' · 返回 '+query.total+' 条'),el('pre',query.sql),
      el('p','参数 '+JSON.stringify(query.params),'sub'));
  }
  if(!turn.queries?.length) details.append(el('p','本轮未执行 SQL。','sub'));
  article.append(details);
  return article;
}
async function readSession(item) {
  selected=item.id;
  const version=++requestVersion;
  for(const button of get('sessions').querySelectorAll('button')) {
    button.setAttribute('aria-current',String(button.dataset.id===item.id));
  }
  get('meta').textContent='';
  get('turns').replaceChildren(el('p','正在读取…','sub'));
  try {
    const turns=await api('sessions/'+encodeURIComponent(item.id));
    if(version!==requestVersion) return;
    get('meta').textContent=turns.length+' 轮';
    get('turns').replaceChildren(...turns.map((turn,index)=>renderTurn(turn,index,index===turns.length-1)));
  } catch(error) {
    if(version===requestVersion) showError(error);
  }
}
async function refresh() {
  const sessions=await api('sessions');
  get('gate').hidden=true;
  get('dashboard').hidden=false;
  get('signout').hidden=false;
  const latest=get('sessions');
  latest.replaceChildren();
  for(const item of sessions) {
    const button=el('button',undefined,'session');
    button.dataset.id=item.id;
    button.append(el('strong',item.preview || '购车对话'),el('span',time.format(item.lastAt)+' · '+item.turns+' 轮','sub'));
    button.onclick=()=>readSession(item);
    latest.append(button);
  }
  const next=sessions.find(item=>item.id===selected) ?? sessions[0];
  if(next) await readSession(next);
  else {
    get('meta').textContent='';
    latest.append(el('p','还没有聊天记录。','sub'));
    get('turns').replaceChildren(el('p','顾客发出消息后，就会出现在这里。','sub'));
  }
}

get('login').onsubmit=async event=>{
  event.preventDefault();
  status();
  const field=get('password');
  const button=event.currentTarget.querySelector('button');
  button.disabled=true;
  try {
    await api('login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:field.value})});
    field.value='';
    await refresh();
  } catch(error) {
    field.value='';
    showError(error);
    field.focus();
  } finally {
    button.disabled=false;
  }
};
get('reload').onclick=async ()=>{
  status();
  try { await refresh(); } catch(error) { showError(error); }
};
get('signout').onclick=async ()=>{
  try {
    await api('logout',{method:'POST'});
    status();
    showLogin();
  } catch(error) { showError(error); }
};
try { await refresh(); } catch(error) {
  if(error.status===401) showLogin();
  else showError(error);
}
