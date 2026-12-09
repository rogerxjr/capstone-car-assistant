import { localeOf, localeStorageKey, vehicleTitle } from './locale.mjs';

const get = id => document.getElementById(id);
const locales = {
  zh: {
    mark:'选', admin:'管理后台', actions:'后台页面操作', back:'返回选车助手', signout:'退出',
    login:'管理员登录', password:'管理员密码', enter:'进入后台', access:'请输入项目负责人提供的管理密码。',
    recent:'最近 7 天的会话', refresh:'刷新', transcript:'聊天记录', customer:'顾客', assistant:'助手',
    choose:'选择一段对话查看记录。', loading:'正在读取…', empty:'还没有聊天记录。', firstChat:'顾客发出消息后，就会出现在这里。',
    session:'购车对话', wrong:'密码不正确。', expired:'请重新登录管理后台。', limited:'尝试次数过多，请稍后再试。',
    unconfigured:'服务尚未配置管理员密码。', missing:'此会话已不可用，请刷新列表。', error:'暂时无法连接，请稍后再试。',
    count:n=>n+' 轮', title:(n,mode)=>'第 '+n+' 轮 · '+mode,
    kinds:{update:'修改正式条件',preview:'假设查询',query:'筛选车辆',lookup:'查询车辆资料',promotion:'咨询优惠',
      keep:'保留条件',clarify:'请求澄清',undo:'撤回修改',accept:'接受方案',reject:'取消方案'},
    interest:'兴趣信号', offer:'询问优惠', trace:'查看运行日志', path:'执行路径', basis:'模型给出的判断依据', raw:'模型实际输出',
    evidenceModel:'模型给出的原话片段', evidenceRules:'系统提取的原话片段',
    noOutput:'本轮未取得可记录的模型输出。', noModel:'本轮由系统直接处理，未调用模型。',
    total:'服务端总耗时', intent:'意图识别', model:'模型调用', sql:'SQL 合计', old:'该轮无耗时记录。',
    noCall:'未发起调用', noQueries:'未查询', noSql:'本轮未执行 SQL。', parameters:'参数',
    seconds:'秒', milliseconds:'毫秒', rows:n=>'返回 '+n+' 条',
  },
  en: {
    mark:'C', admin:'Admin dashboard', actions:'Admin actions', back:'Back to the assistant', signout:'Sign out',
    login:'Admin sign-in', password:'Admin password', enter:'Sign in', access:'Enter the password shared by the project owner.',
    recent:'Sessions from the last 7 days', refresh:'Refresh', transcript:'Chat transcript', customer:'Customer', assistant:'Assistant',
    choose:'Select a conversation to view its transcript.', loading:'Loading transcript…', empty:'No conversations yet.',
    firstChat:'New customer conversations will appear here.', session:'Car shopping chat', wrong:'Incorrect password.',
    expired:'Sign in again to continue.', limited:'Too many attempts. Try again shortly.', unconfigured:'Admin sign-in is not configured.',
    missing:'This session is no longer available. Refresh the list.', error:'The request failed. Please try again.',
    count:n=>n+(n===1?' turn':' turns'), title:(n,mode)=>'Turn '+n+' · '+mode,
    kinds:{update:'Update saved requirements',preview:'Try temporary conditions',query:'Search the catalogue',lookup:'Look up a vehicle',
      promotion:'Ask about offers',keep:'Keep requirements',clarify:'Ask for clarification',undo:'Undo a change',accept:'Accept an option',reject:'Decline an option'},
    interest:'Interest signal', offer:'Asked about offers', trace:'View run log', path:'Processing route', basis:'Model rationale', raw:'Original model output',
    evidenceModel:'Evidence cited by the model', evidenceRules:'Evidence extracted by the system',
    noOutput:'No model output was available for this turn.', noModel:'Handled directly by the application without a model call.',
    total:'Server processing', intent:'Intent recognition', model:'Model request', sql:'Total SQL time', old:'Timing is unavailable for this turn.',
    noCall:'No request', noQueries:'No query', noSql:'No SQL was executed for this turn.', parameters:'Parameters',
    seconds:'s', milliseconds:'ms', rows:n=>n+(n===1?' row':' rows')+' returned',
  },
};
const diagnosticTerms = {
  本地规则:'Built-in rules', 车型目录匹配:'Catalogue lookup', 车型指代检查:'Vehicle reference check',
  结果分页:'Result pagination', 问候:'Greeting', 优惠咨询识别:'Offer inquiry',
  正式查询:'Search with saved requirements', 假设查询:'Search with temporary requirements',
  详情查询:'Vehicle lookup', 优惠问题的车型查询:'Vehicle lookup for an offer inquiry',
  预算金额:'Budget amount', 正式预算:'Saved budget', 车辆价格:'Vehicle price', 座位数:'Seats', 动力:'Powertrain', 车身:'Body style',
  情景信号:'Hypothetical wording', 恢复信号:'Undo wording', 方案编号:'Option reference', 正式修改:'Explicit change', 纠正信号:'Correction wording',
  表达兴趣:'Expression of interest', 询问优惠:'Offer inquiry',
};
const diagnosticTermsZh = Object.fromEntries(Object.entries(diagnosticTerms).map(([zh,en])=>[en,zh]));
Object.assign(diagnosticTermsZh,{Budget:'预算金额',Seats:'座位数',Powertrain:'动力','Body style':'车身'});

let preferred;
try { preferred=localStorage.getItem(localeStorageKey); } catch {}
let locale=localeOf(preferred);
let selected=null;
let list=[];
let transcript=null;
let loading=false;
let errorKey='';
let requestVersion=0;
const t=()=>locales[locale];
const time=stamp=>new Intl.DateTimeFormat(locale==='en'?'en-MY':'zh-CN',{
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
}).format(stamp);
const duration=ms=>ms>=1000?(ms/1000).toFixed(2)+' '+t().seconds:ms.toFixed(2)+' '+t().milliseconds;
function diagnostic(label) {
  if(locale==='zh') return diagnosticTermsZh[label] ?? label.replace(/^Candidate option ([AB])$/,'候选方案 $1');
  return diagnosticTerms[label] ?? label.replace(/^候选方案 ([AB])$/,'Candidate option $1');
}
function routeNote(value) {
  if(locale==='zh') return value;
  if(value==='识别到优惠询问，按对话中的车型查询参考资料。') return 'Looked up the referenced vehicle to answer the offer inquiry.';
  if(value==='识别到优惠询问，当前不能唯一确定车型。') return 'The offer inquiry did not identify a unique vehicle.';
  if(value.endsWith('已切换到规则。')) {
    const status=value.match(/HTTP \d{3}/)?.[0];
    return (status?'The model request returned '+status:'The model was unavailable or returned an invalid response')+'. Built-in rules handled this turn.';
  }
  return value;
}
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!==undefined) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
async function api(path,options) {
  const response=await fetch('/api/admin/'+path,options);
  if(!response.ok) throw Object.assign(Error('Admin request failed'),{status:response.status});
  return response.json();
}
function status(key='') {
  errorKey=key;
  get('status').textContent=key?t()[key]:'';
}
function showLogin() {
  requestVersion++;
  selected=null;
  list=[];
  transcript=null;
  loading=false;
  get('dashboard').hidden=true;
  get('signout').hidden=true;
  get('gate').hidden=false;
  get('sessions').replaceChildren();
  get('turns').replaceChildren();
  get('meta').textContent='';
}
function showError(error,operation) {
  if(error.status===401) showLogin();
  const key=error.status===401?(operation==='login'?'wrong':'expired'):
    error.status===429?'limited':error.status===503 && operation==='login'?'unconfigured':
    error.status===404?'missing':'error';
  status(key);
}
function message(label,text,cls) {
  const block=el('div',undefined,'message '+cls);
  block.append(el('span',label,'role'),el('p',text,'bubble'));
  return block;
}
function renderTurn(turn,index,expanded,rawExpanded) {
  const article=el('article',undefined,'audit-turn');
  const title=el('div',undefined,'audit-heading');
  title.append(el('h3',t().title(index+1,t().kinds[turn.kind]??turn.kind)),el('span',time(turn.recordedAt),'sub'));
  article.append(title,message(t().customer,turn.text,'customer'),message(t().assistant,turn.reply,'assistant'));
  if(turn.interest) {
    const event=turn.interest.event==='询问优惠'?t().offer:turn.interest.event;
    const vehicle=turn.interest.vehicle?vehicleTitle(locale,turn.interest.vehicle):'';
    article.append(el('p',[t().interest,event,vehicle].filter(Boolean).join(' · '),'audit-signal'));
  }
  const details=el('details',undefined,'trace-box');
  details.open=expanded;
  details.append(el('summary',t().trace));
  const analysis=turn.analysis ?? {};
  details.append(el('p',t().path+' · '+diagnostic(turn.mode),'sub'));
  const timing=turn.timing;
  if(timing) {
    const modelText=timing.modelMs===null?t().noCall:duration(timing.modelMs);
    const sqlText=turn.queries?.length?duration(timing.sqlMs):t().noQueries;
    details.append(el('p',[
      t().total+' '+duration(timing.totalMs),t().intent+' '+duration(timing.intentMs),
      t().model+' '+modelText,t().sql+' '+sqlText,
    ].join(' · '),'audit-signal'));
  } else {
    details.append(el('p',t().old,'sub'));
  }
  if(analysis.routeNote) details.append(el('p',routeNote(analysis.routeNote),'sub'));
  if(analysis.basis) details.append(el('p',t().basis+' · '+analysis.basis));
  if(turn.evidence?.length) {
    const source=analysis.evidenceSource==='模型给出的原话片段'?t().evidenceModel:t().evidenceRules;
    const pieces=turn.evidence.map(item=>'“'+item.text+'” ('+diagnostic(item.label)+')').join(' · ');
    details.append(el('p',source+' · '+pieces));
  }
  if(analysis.output) {
    const raw=el('details',undefined,'raw-model');
    raw.open=rawExpanded;
    raw.append(el('summary',t().raw),el('pre',analysis.output));
    details.append(raw);
  } else {
    details.append(el('p',analysis.provider?t().noOutput:t().noModel,'sub'));
  }
  for(const query of turn.queries ?? []) {
    const elapsed=typeof query.durationMs==='number'?' · '+duration(query.durationMs):'';
    details.append(el('h4',diagnostic(query.label)+' · '+t().rows(query.total)+elapsed),el('pre',query.sql),
      el('p',t().parameters+' '+JSON.stringify(query.params),'sub'));
  }
  if(!turn.queries?.length) details.append(el('p',t().noSql,'sub'));
  article.append(details);
  return article;
}
function renderSessions() {
  const container=get('sessions');
  container.replaceChildren();
  for(const item of list) {
    const button=el('button',undefined,'session');
    button.setAttribute('aria-current',String(item.id===selected));
    button.append(el('strong',item.preview || t().session),el('span',time(item.lastAt)+' · '+t().count(item.turns),'sub'));
    button.onclick=()=>readSession(item);
    container.append(button);
  }
  if(!list.length) container.append(el('p',t().empty,'sub'));
}
function renderTranscript(preserveExpanded=false) {
  const pane=get('turns');
  get('meta').textContent=transcript?t().count(transcript.length):'';
  if(!transcript) {
    pane.replaceChildren(el('p',loading?t().loading:list.length?t().choose:t().firstChat,'sub'));
    return;
  }
  const expanded=preserveExpanded?[...pane.querySelectorAll('.trace-box')].map(details=>details.open):[];
  const raw=preserveExpanded?[...pane.querySelectorAll('.audit-turn')].map(turn=>turn.querySelector('.raw-model')?.open):[];
  pane.replaceChildren(...transcript.map((turn,index)=>renderTurn(turn,index,expanded[index]??index===transcript.length-1,raw[index]??false)));
}
function renderLocale() {
  document.documentElement.lang=locale==='en'?'en':'zh-CN';
  document.title=t().admin;
  const toggle=get('language');
  toggle.textContent=locale==='en'?'中文':'English';
  toggle.lang=locale==='en'?'zh-CN':'en';
  for(const el of document.querySelectorAll('[data-copy]')) el.textContent=t()[el.dataset.copy];
  for(const el of document.querySelectorAll('[data-aria]')) el.setAttribute('aria-label',t()[el.dataset.aria]);
  status(errorKey);
  if(!get('dashboard').hidden) {
    renderSessions();
    renderTranscript(true);
  }
}
async function readSession(item) {
  selected=item.id;
  const version=++requestVersion;
  transcript=null;
  loading=true;
  status();
  renderSessions();
  renderTranscript();
  try {
    const data=await api('sessions/'+encodeURIComponent(item.id));
    if(version!==requestVersion) return;
    transcript=data;
    loading=false;
    renderTranscript();
  } catch(error) {
    if(version===requestVersion) {
      loading=false;
      renderTranscript();
      showError(error);
    }
  }
}
async function refresh() {
  const sessions=await api('sessions');
  list=sessions;
  get('gate').hidden=true;
  get('dashboard').hidden=false;
  get('signout').hidden=false;
  const next=list.find(item=>item.id===selected) ?? list[0];
  if(next) await readSession(next);
  else {
    selected=null;
    transcript=null;
    loading=false;
    renderSessions();
    renderTranscript();
  }
}
get('language').onclick=()=>{
  locale=locale==='en'?'zh':'en';
  preferred=locale;
  try { localStorage.setItem(localeStorageKey,locale); } catch {}
  renderLocale();
};
window.addEventListener('storage',event=>{
  if(event.key!==localeStorageKey || !event.newValue) return;
  preferred=localeOf(event.newValue);
  locale=preferred;
  renderLocale();
});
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
    showError(error,'login');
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
renderLocale();
if(!preferred) {
  try {
    const response=await fetch('/api/catalogue');
    if(response.ok) {
      const settings=await response.json();
      if(!preferred) {
        locale=localeOf(settings.defaultLocale);
        renderLocale();
      }
    }
  } catch {}
}
try { await refresh(); } catch(error) {
  if(error.status===401) showLogin();
  else showError(error);
}
