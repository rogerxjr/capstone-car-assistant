import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { Annotation, StateGraph, START, END } from '@langchain/langgraph';
import { counts, emptyState, mentionedVehicles, money, powerName, runQuery, vehicleName } from './catalogue.mjs';
import { configuredModel, guardModelIntent, modelIntent, offlineIntent, validateIntent } from './intent.mjs';
import { startLocalModel, waitForLocalModel } from './local-model.mjs';
import { announceAdmin, isAdmin, listenHost, login, logout } from './admin-auth.mjs';
import { listChats, readChat, saveTurn } from './audit.mjs';
import { offerLinks } from './offer-links.mjs';
import { localeOf, term, vehicleTitle } from './locale.mjs';

const pages = Object.fromEntries([
  ['/', 'index.html', 'text/html'],
  ['/admin', 'admin.html', 'text/html'],
  ['/ui.mjs', 'ui.mjs', 'text/javascript'],
  ['/locale.mjs', 'locale.mjs', 'text/javascript'],
  ['/admin-ui.mjs', 'admin-ui.mjs', 'text/javascript'],
  ['/style.css', 'style.css', 'text/css'],
].map(([route, file, type]) => [route, [readFileSync(new URL(file, import.meta.url)), type]]));

const sessions = new Map();
const newSession = () => ({ state: { ...emptyState }, history: [], pending: [], changes: [], lastPreview: null,
  busy: false, lastDetails: null, lastResults: [], lastSearch:null });
const types = { budget: '预算', seats: '座位', power: '动力', body: '车身', preference: '车身偏好' };
const defaultLocale = localeOf(process.env.CAPSTONE_DEFAULT_LOCALE);
const changed = (before, after) => Object.keys(types).filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));

function offersFor(state, lab) {
  if (!state.budget || state.power !== 'BEV') return { offers:[], checks:[] };
  const budgetTest = runQuery({ ...state, budget: null },null,lab);
  const next = budgetTest.rows.filter(car => car.price_rm > state.budget).sort((a,b) => a.price_rm-b.price_rm)[0];
  const powerTest = runQuery({ ...state, power: 'PHEV' },null,lab);
  const checks = [
    { id: 'A', patch: next ? { budget: next.price_rm } : {}, label: next ? '将预算提高到 ' + money(next.price_rm) : '',
      labelEn:next ? 'Raise the budget to '+money(next.price_rm) : '', query: budgetTest },
    { id: 'B', patch: { power: 'PHEV' }, label: '只将动力改为插电混动', labelEn:'Switch only the powertrain to plug-in hybrid', query: powerTest },
  ];
  return { offers:checks.filter(offer=>offer.label && offer.query.rows.length), checks };
}

function processTurn(session, text, intent, mode, lab, analysis, locale) {
  const en = locale==='en';
  const say = (zh,english) => en ? english : zh;
  const before = session.state;
  let state = before;
  let { pending, changes } = session;
  let kind = intent.kind;
  let patch = intent.patch;
  let reply = '';
  let query = null;
  let scope = null;
  let queried = null;
  let links = [];
  let interest = null;
  const search = intent.more ? session.lastSearch : null;
  const proposal = pending.find(option => option.id === intent.proposal);
  const options = pending.map(option=>en?'Option '+option.id+' ('+option.labelEn+')':'方案 '+option.id+'（'+option.label+'）');
  const question = en && /[\p{Script=Han}]/u.test(intent.question ?? '') ? null : intent.question;
  if (kind === 'accept') {
    if (proposal) patch = proposal.patch;
    else kind = 'clarify';
  }
  if (kind === 'undo' && !Object.keys(patch).length) {
    const fields = intent.fields.length ? intent.fields : changes.at(-1)?.fields ?? [];
    patch = Object.fromEntries(fields.flatMap(field => {
      const revision = changes.findLast(entry => entry.fields.includes(field));
      return revision ? [[field, revision.before[field]]] : [];
    }));
    if (!Object.keys(patch).length) kind = 'clarify';
  }
  if (kind === 'clarify' || (kind === 'lookup' && !intent.target)) {
    kind = 'clarify';
    reply = question || (pending.length
      ? say('你指的是'+options.join('，还是')+'？确认前先保留现有条件。',
        'Did you mean '+options.join(' or ')+'? I’ll keep your current requirements until you choose.')
      : say('请告诉我想修改哪项条件，或者想查看哪款车。','Which requirement would you like to change, or which car would you like to see?'));
  } else if (kind === 'keep' || kind === 'reject') {
    if (kind === 'reject' && proposal) pending = pending.filter(option => option.id !== proposal.id);
    reply = kind === 'reject' && proposal
      ? say('已移除方案 '+proposal.id+'，正式购车条件保持不变。','I’ve removed option '+proposal.id+'. Your saved requirements are unchanged.')
      : ['问候','结果分页'].includes(mode) ? question : say('明白，正式购车条件保持不变。','Your saved requirements are unchanged.');
  } else if (kind === 'promotion') {
    if (intent.target) {
      scope = '优惠问题的车型查询';
      query = runQuery(state,intent.target,lab);
    }
    const car = query?.rows[0];
    const name = car && vehicleTitle(locale,car.name);
    interest = { event:'询问优惠', vehicle:car?.name ?? null };
    links = offerLinks(car);
    reply = car?.source==='simulation'
      ? say('你在考虑 '+name+'。这款是示例车型，库中没有可核实的优惠。我可以给你一个查询马来西亚实车和报价的入口。',
        name+' is a sample vehicle, so I don’t have a verified offer for it. You can use the link below to browse real listings in Malaysia.')
      : car ? say('目前没有 '+name+' 的已核实优惠金额，可以到下方品牌官网或实车列表查看。优惠以具体年款、经销商和日期为准。',
        'I don’t have a verified discount for the '+name+'. Check the links below for current offers. Eligibility can depend on the model year, dealer, and date.')
      : say('你想问哪款车的优惠？可以点车辆卡，或把车型名称发给我。你也可以先查看马来西亚的实车列表。',
        'Which car would you like to check for offers? Pick a vehicle card or tell me its model name. You can also browse real listings in Malaysia.');
  } else if (kind === 'lookup') {
    query = runQuery(state, intent.target, lab);
    scope = '详情查询';
    const car = query.rows[0];
    const name = vehicleTitle(locale,car.name);
    if (car.source === 'jpj') {
      reply = say('查到了 '+name+' 的马来西亚车型登记资料。详情卡里有统计期间、登记量和已记录的动力类型。这份资料未提供价格、座位数或具体配置。',
        'I found Malaysian registration data for the '+name+'. The card shows the period, registration count, and recorded powertrains. The source does not include price, seats, or trim specifications.');
    } else {
      const seats = car.seats===null ? '座位数待核实' : car.seats+' 座';
      const km = car.odometer.toLocaleString('en-MY');
      if (/续航|油耗|电池容量|\brange\b|fuel economy|battery capacity/i.test(text)) {
        reply = say('这份示例库存没有 '+name+' 的续航、油耗或电池容量数据。已有配置在下方车辆卡里。',
          'The sample catalogue has no range, fuel economy, or battery capacity data for the '+name+'. The card shows the available specifications.');
      } else if (/里程|跑了.*公里|多少公里|mileage|odometer|kilomet[er]+/i.test(text)) {
        reply = say(name+' 在示例库存中的行驶里程为 '+km+' 公里。','The sample catalogue lists the '+name+' at '+km+' km.');
      } else {
        reply = say(name+' 是一款'+powerName(car.powertrain)+car.body+'，'+seats+'，目录的模拟报价为 '+money(car.price_rm)+'。年款、里程和变速箱可以看下方车辆卡。',
          'The '+name+' is listed as a '+term('en',car.powertrain).toLowerCase()+' '+term('en',car.body)+
          (car.seats===null?' with unverified seating':' with '+car.seats+' seats')+'. The simulated price is '+money(car.price_rm)+'. See the card for year, mileage, and transmission.');
      }
    }
    if (intent.gap && state.budget !== null && car.price_rm != null) {
      const gap = car.price_rm - state.budget;
      reply += gap > 0 ? say('高于当前预算 '+money(gap)+'。',' That is '+money(gap)+' over your current budget.')
        : say('在当前预算内。',' It is within your current budget.');
    }
  } else {
    if (['update','accept','undo'].includes(kind)) {
      state = { ...before, ...patch };
      const fields = changed(before, state);
      if (fields.length) {
        changes = [...changes, { before, fields }];
        pending = [];
      }
    }
    queried = search?.criteria ?? (kind === 'preview' ? { ...state, ...patch } : state);
    scope = search?.scope ?? (kind === 'preview' ? '假设查询' : '正式查询');
    query = runQuery(queried,null,lab,search?.next ?? 0);
    if (scope === '假设查询') reply = say('这是按假设条件试查，正式购车条件保持不变。','I searched using the temporary conditions. Your saved requirements are unchanged. ');
    const end = query.offset+query.rows.length;
    reply += query.total
      ? say('示例库存里有 '+query.total+' 辆符合'+(query.offset ? '，这是第 '+(query.offset+1)+'–'+end+' 辆' :
        query.total>end?'，先列出'+end+'辆':'')+'。点车辆卡可查看详情。',
        query.total+' '+(query.total===1?'sample vehicle matches':'sample vehicles match')+
        (query.offset || query.total>end ? ', showing '+(query.offset+1)+'–'+end : '')+'. Open a card for details.')
      : say('示例库存里暂时没有已确认满足全部条件的车辆。你可以调整一项条件再看看。',
        'No sample vehicles are confirmed to meet all of your requirements. Try adjusting one requirement.');
  }
  const { offers, checks } = kind === 'update' && query?.total === 0 && !pending.length ? offersFor(state,lab) : { offers:[],checks:[] };
  if (offers.length) {
    pending = offers.map(({ query: unused, ...offer }) => offer);
    reply += say('可以考虑'+pending.map(option=>'方案 '+option.id+'（'+option.label+'）').join('，或')+'。这些方案还没应用。',
      ' You could try '+pending.map(option=>'option '+option.id+' ('+option.labelEn+')').join(' or ')+'. These options have not been applied.');
  }
  const queries = query ? [{label:scope, sql:query.sql, params:query.params, total:query.total, durationMs:query.durationMs}] : [];
  for (const { id, query:{ sql,params,total,durationMs } } of checks) {
    queries.push({label:'候选方案 '+id,sql,params,total,durationMs});
  }
  const trace = { text, kind, evidence: intent.evidence, before, state, changed: changed(before, state), queried,
    scope, query, queries, reply, locale, links, interest, pending, offers, mode, analysis, usage: intent.usage };
  Object.assign(session, { state, pending, changes, lastPreview: kind === 'preview' ? trace : null,
    history: [...session.history.slice(-7), { customer: text, assistant: reply }] });
  if (['lookup','promotion'].includes(kind) && query?.rows.length) session.lastDetails=query.rows[0].id;
  if (queried) {
    session.lastDetails=null;
    session.lastResults=query.rows.map(row=>({id:row.id,name:row.name}));
    const next=query.offset+query.rows.length;
    session.lastSearch={ criteria:queried, scope, next, more:next<query.total };
  }
  return trace;
}

function injectBudgetFault(session, lab) {
  const prior = session.lastPreview;
  if (!prior || prior.state.budget === null || prior.queried.budget === null || prior.state.budget === prior.queried.budget) {
    throw Error('请先完成一次改变预算的假设查询。');
  }
  const before = session.state;
  const state = { ...before, budget: prior.queried.budget };
  session.state = state;
  session.changes.push({ before, fields: ['budget'] });
  session.pending = [];
  session.lastPreview = null;
  return { text: '人为注入预算错误', kind: 'fault', evidence: [], before, state, changed: ['budget'], queried: state,
    scope: '错误状态下的查询', query: runQuery(state,null,lab), offers: [], pending: [],
    reply: '演示操作：假设预算被误存为 ' + money(state.budget) + '。现在可以用一句话纠正。', mode: 'fault' };
}

const runtime = startLocalModel();
const model = process.env.CAPSTONE_OFFLINE ? null : configuredModel();
let readiness;
function localReady() {
  readiness ??= waitForLocalModel(runtime).catch(error=>{ readiness=null; throw error; });
  return readiness;
}

async function understandTurn({ text, session, target, lab, locale }) {
  const say = (zh,en)=>locale==='en'?en:zh;
  const candidates = mentionedVehicles(text,lab);
  if (!lab && !target && /^(看看?更多|查看更多|下一批|还有别的(?:吗)?|还有哪些|(?:show (?:me )?|see )?more(?: vehicles| cars)?|next page)[？?。.!！]*$/i.test(text)) {
    const previous = session.lastSearch;
    if (!previous?.more) {
      const reply=previous?say('这批符合条件的车辆已经看完了。','You’ve seen all the matches for this search.')
        :say('请先告诉我想按什么条件找车。','Tell me your requirements first so I can look for cars.');
      return { intent:{ ...validateIntent({kind:'keep'},text), question:reply }, engine:'结果分页' };
    }
    return { intent:{ ...validateIntent({kind:previous.scope==='假设查询'?'preview':'query'},text), more:true }, engine:'结果分页' };
  }
  if (/^(你好|您好|哈喽|hi|hello)[！!。\s]*$/i.test(text)) {
    return { intent:validateIntent({kind:'keep',question:say('你好！告诉我你的预算和想要的车，或者发一个车型名称，我帮你查。',
      'Hi! Tell me what kind of car you want and your budget, or send me a model name.')},text), engine:'问候' };
  }
  const ordinal = text.match(/第\s*([一二三四五六七八1-8])\s*(辆|款)/)?.[1];
  const position = ordinal ? ('一二三四五六七八'.indexOf(ordinal)+1 || Number(ordinal)) : null;
  const previous = position ? session.lastResults[position-1]?.id :
    /这辆|这款|这台|这张|这部|这个|那辆|那款|那台|它的|\b(?:this|that) (?:one|car|vehicle|model)\b/i.test(text)
      ? session.lastDetails ?? (session.lastResults.length===1 ? session.lastResults[0].id : null) : null;
  const deal = text.match(/优惠|折扣|折让|打折|便宜一点|便宜点|促销|返现|折多少钱|rebate|discount|promotion/i);
  if (!lab && deal) {
    const match = target || (candidates.length===1 ? candidates[0].id : previous);
    const evidence = [{text:deal[0],label:'询问优惠'}];
    const positive = text.match(/不错|挺喜欢|有兴趣|满意|看上/);
    if (positive) evidence.unshift({text:positive[0],label:'表达兴趣'});
    return { intent:validateIntent({kind:'promotion',target:match,evidence},text),engine:'优惠咨询识别',
      analysis:{routeNote:match?'识别到优惠询问，按对话中的车型查询参考资料。':'识别到优惠询问，当前不能唯一确定车型。'} };
  }
  const changesConditions = /如果|预算.*改|换成|只看|正式.*改|取消.*假设|\bwhat if\b|change.*budget|switch to|only show/i.test(text);
  const contextualDetails = candidates.length===1 && !changesConditions;
  const relativeDetails = previous && !changesConditions &&
    /看下|看看|看一看|详情|信息|报价|价格|多少|配置|介绍|里程|续航|颜色|车况|什么|\b(?:show|details?|mileage|prices?|range|color|specs?)\b/i.test(text);
  if (target || contextualDetails || relativeDetails) {
    const match = target || (contextualDetails ? candidates[0].id : previous);
    return { intent:validateIntent({kind:'lookup',target:match,gap:/超出|比.*贵|over (?:my|the) budget/i.test(text)},text), engine:'车型目录匹配' };
  }
  if (/详情|信息|价格|多少钱|续航|配置/.test(text) && /这款|这辆|那款|那辆/.test(text)) {
    return { intent:validateIntent({kind:'clarify',question:'你想看哪款车？可以点车辆卡，或发我车型名称。'},text), engine:'车型指代检查' };
  }
  const context = { state:session.state, pending:session.pending, history:session.history, candidates,locale };
  const fallback = () => validateIntent(offlineIntent(text,context),text);
  if (lab || !model) return { intent:fallback(),engine:'本地规则' };
  let analysis = { provider:model.name };
  let modelMs = null;
  try {
    await localReady();
    const started = performance.now();
    let response;
    try {
      response = await modelIntent(text,context,model);
    } finally {
      modelMs = performance.now()-started;
    }
    analysis = { provider:response.resolvedModel || model.name, output:response.output.slice(0,12000) };
    const raw = { ...JSON.parse(response.output), usage:response.usage };
    if (typeof raw.basis==='string') analysis.basis=raw.basis.slice(0,300);
    const rule = fallback();
    const validated = validateIntent(raw,text);
    analysis.evidenceSource = validated.evidence.length ? '模型给出的原话片段' : '系统提取的原话片段';
    if (!validated.evidence.length) validated.evidence=rule.evidence;
    return { intent:guardModelIntent(validated,rule,text,candidates),engine:analysis.provider,analysis,modelMs };
  } catch (error) {
    const note = error.message.includes('HTTP') ? error.message : '模型超时、不可达或返回格式无效';
    return { intent:fallback(),engine:'本地规则',analysis:{...analysis,routeNote:note+'，已切换到规则。'},modelMs };
  }
}

const workflow = new StateGraph(Annotation.Root({
  text:Annotation(), session:Annotation(), target:Annotation(), lab:Annotation(), locale:Annotation(),
  intent:Annotation(), engine:Annotation(), analysis:Annotation(), trace:Annotation(), intentMs:Annotation(), modelMs:Annotation(),
}))
  .addNode('understand',async state=>{
    const started=performance.now();
    const result=await understandTurn(state);
    return {...result,intentMs:performance.now()-started};
  })
  .addNode('query_and_reply',({ text, session, intent, engine, lab, analysis, locale, intentMs, modelMs })=>{
    const trace = processTurn(session,text,intent,engine,lab,analysis,locale);
    trace.timing = { intentMs, modelMs:modelMs ?? null,
      sqlMs:trace.queries.reduce((total,query)=>total+query.durationMs,0) };
    return {trace};
  })
  .addEdge(START,'understand').addEdge('understand','query_and_reply').addEdge('query_and_reply',END).compile();

function customerTurn(trace) {
  return { kind:trace.kind, reply:trace.reply, state:trace.state, before:trace.before, changed:trace.changed,
    cars:trace.kind==='promotion'?[]:trace.query?.rows ?? [], total:trace.query?.total ?? 0, links:trace.links,
    more:Boolean(trace.queried && trace.query && trace.query.offset+trace.query.rows.length<trace.query.total) };
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req.setEncoding('utf8')) {
    body += chunk;
    if (body.length > 12000) throw Error('请求内容过长。');
  }
  return JSON.parse(body);
}

export const server = createServer(async (req, res) => {
  const requestStarted = performance.now();
  if (req.method === 'GET' && Object.hasOwn(pages,req.url)) {
    const [body, type] = pages[req.url];
    return send(res, 200, body, type);
  }
  if (req.method === 'GET' && req.url === '/healthz') return send(res,200,{ok:true});
  if (req.method === 'GET' && req.url === '/api/catalogue') return send(res,200,{...counts,defaultLocale});
  if (req.method === 'POST' && req.url === '/api/admin/login') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res,415,{error:'请求需要 JSON。'});
    try {
      const { password } = await readJson(req);
      const result = login(req,password);
      if (result.cookie) res.setHeader('Set-Cookie',result.cookie);
      return send(res,result.status,result.error?{error:result.error}:{ok:true});
    } catch {
      return send(res,400,{error:'无法读取登录请求。'});
    }
  }
  if (req.method === 'POST' && req.url === '/api/admin/logout') {
    res.setHeader('Set-Cookie',logout(req));
    return send(res,200,{ok:true});
  }
  if (req.method === 'GET' && req.url === '/api/admin/sessions') {
    if (!isAdmin(req)) return send(res,401,{error:'需要管理员账号。'});
    return send(res,200,listChats());
  }
  if (req.method === 'GET' && req.url.startsWith('/api/admin/sessions/')) {
    if (!isAdmin(req)) return send(res,401,{error:'需要管理员账号。'});
    const chat = readChat(req.url.slice('/api/admin/sessions/'.length));
    return chat.length ? send(res,200,chat) : send(res,404,{error:'未找到对话。'});
  }
  const lab = req.url.startsWith('/api/lab/');
  if (req.method !== 'POST' || !['/api/turn','/api/lab/turn','/api/lab/fault'].includes(req.url)) return send(res, 404, { error: '未找到页面。' });
  if (lab && !isAdmin(req) && !process.env.CAPSTONE_TEST) return send(res,401,{error:'需要管理员账号。'});
  try {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: '请求需要 JSON。' });
    const { id, text, vehicleId, locale } = await readJson(req);
    if (typeof id !== 'string' || !/^[a-z0-9-]{36}$/i.test(id)) return send(res, 400, { error: '会话 ID 无效。' });
    if (!sessions.has(id)) {
      if (sessions.size >= 100) {
        const oldest = [...sessions].find(([,session])=>!session.busy)?.[0];
        if (!oldest) return send(res,503,{error:'客服暂忙，请稍后重试。'});
        sessions.delete(oldest);
      }
      sessions.set(id, newSession());
    }
    const session = sessions.get(id);
    if (session.busy) return send(res, 409, { error: '上一条消息正在处理。' });
    if (req.url === '/api/lab/fault') return send(res, 200, injectBudgetFault(session,lab));
    if (typeof text !== 'string' || !text.trim() || text.length > 600 || (vehicleId != null && !vehicleName(vehicleId))) {
      return send(res, 400, { error: '请输入 1–600 字的购车请求。' });
    }
    session.busy = true;
    try {
      const { trace } = await workflow.invoke({text:text.trim(), session, target:vehicleId ?? null, lab,
        locale:localeOf(locale ?? (lab ? 'zh' : defaultLocale))});
      trace.timing.totalMs = performance.now()-requestStarted;
      if (!lab) saveTurn(id,trace);
      return send(res,200,lab ? trace : customerTurn(trace));
    } finally {
      session.busy = false;
    }
  } catch (error) {
    console.warn('对话处理失败：'+error.name);
    send(res,422,{error:'这一轮暂时无法处理，请重试。'});
  }
});

if (!process.env.CAPSTONE_TEST) {
  const port = Number(process.env.PORT || process.env.CAPSTONE_PORT || 8777);
  if (runtime) {
    server.once('close',()=>runtime.child.kill());
    process.once('SIGINT',()=>server.close());
    process.once('SIGTERM',()=>server.close());
  }
  server.listen(port,listenHost,()=>{
    console.log('Capstone MVP: http://'+listenHost+':'+server.address().port);
    announceAdmin();
  });
  if (runtime) localReady().then(()=>console.log('本地 Qwen 已就绪。')).catch(error=>console.warn(error.message));
}
