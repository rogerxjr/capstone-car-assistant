import { checkPatch, fixtures, vehicleName } from './catalogue.mjs';

const digits = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function number(text) {
  if (!text.includes('十') || text === '十') return digits[text] ?? Number(text);
  const [left, right] = text.split('十');
  return (digits[left] ?? 1) * 10 + (digits[right] ?? 0);
}

function offlineEnglish(text, context) {
  const evidence=[];
  const patch={};
  function match(regex,label) {
    const hit=text.match(regex);
    if(hit) evidence.push({text:hit[0],label});
    return hit;
  }
  const budget=match(/\b(?:RM\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand\b)?|(\d{1,3}(?:\.\d+)?)\s*(k\b|thousand\b))/i,'Budget');
  if(budget) patch.budget=Math.round(Number((budget[1]??budget[3]).replaceAll(',',''))*(budget[2]||budget[4]?1000:1));
  const seats=match(/\b(at least\s+|exactly\s+)?(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})[- ]+seats?\b/i,'Seats');
  if(seats) {
    const numbers=['','','two','three','four','five','six','seven','eight','nine','ten'];
    const count=Number(seats[2])||numbers.indexOf(seats[2].toLowerCase());
    patch.seats={op:seats[1]?.toLowerCase().includes('least')?'>=':'=',count};
  }
  const fuel=match(/\b(plug-in hybrid|plug in hybrid|PHEV|non-plug-in hybrid|hybrid|HEV|battery electric|electric|BEV|petrol|gasoline|diesel)\b/i,'Powertrain');
  if(fuel) {
    const value=fuel[0].toLowerCase();
    patch.power=value==='diesel'?'柴油':/petrol|gasoline/.test(value)?'汽油':
      /^plug|phev/.test(value)?'PHEV':/hybrid|hev/.test(value)?'HEV':'BEV';
  }
  const body=match(/\b(any body style|SUVs?|MPVs?|sedans?)\b/i,'Body style');
  if(body) {
    const type=body[0].toUpperCase().replace(/S$/,'');
    const value=type==='SEDAN'?'轿车':['SUV','MPV'].includes(type)?type:null;
    if(value && /prefer|preference|ideally/i.test(text)) patch.preference=value;
    else patch.body=value?[value]:null;
  }
  const result=(kind,fields={})=>({kind,patch:{},evidence,...fields});
  const option=text.match(/\b(?:option|plan)\s+([AB])\b/i)?.[1]?.toUpperCase();
  if(option && /reject|ignore|drop|remove|no need/i.test(text)) return result('reject',{proposal:option});
  if(option && /accept|choose|take|go with|^option/i.test(text)) return result('accept',{proposal:option});
  if(/\b(undo|revert|roll back)\b/i.test(text)) {
    const fields=/budget/i.test(text)?['budget']:/fuel|powertrain/i.test(text)?['power']:[];
    return result('undo',{patch,fields});
  }
  if(/\b(only asking|just asking|do not change|don't change|leave it as is)\b/i.test(text)) return result('keep');
  if(/\b(what if|if|suppose|hypothetical|just to see)\b/i.test(text)) {
    return Object.keys(patch).length?result('preview',{patch}):result('clarify',{question:'Which requirement should I try changing?'});
  }
  if(Object.keys(patch).length) return result('update',{patch});
  if(/\b(do that|go ahead|sounds good)\b/i.test(text) && context.pending.length) {
    return context.pending.length===1?result('accept',{proposal:context.pending[0].id}):result('clarify');
  }
  if(/\b(show|find|recommend|search|match|cars|vehicles)\b/i.test(text)) return result('query');
  return result('clarify',{question:'Would you like to look up a car or change your current requirements?'});
}

export function offlineIntent(text, context) {
  if (!/[\p{Script=Han}]/u.test(text) && /[a-z]/i.test(text)) return offlineEnglish(text,context);
  const evidence = [];
  const patch = {};
  function capture(regex, label) {
    const match = text.match(regex);
    if (match) evidence.push({ text: match[0], label });
    return match;
  }
  const comparison = capture(/如果|假设|试算|只是问问|只是了解一下/, '情景信号');
  const correction = /还是|应为|说错|纠正/.test(text) && /预算/.test(text) && !/对吧[？?]?$/.test(text);
  if (correction) capture(/预算还是|应为|说错|纠正/, '纠正信号');
  capture(/正式(?:把.{0,8}?)?改(?:成|为)?/, '正式修改');
  const undo = capture(/撤回|恢复最初|改回/, '恢复信号');
  const letter = capture(/方案\s*([AB])\b/i, '方案编号')?.[1]?.toUpperCase();
  const hold = /先别改|不提高了|保持这样|保持不变|都不变/.test(text);
  const price = /多少钱|价格|超出.*多少/.test(text);
  const moneyPattern = /(?:RM\s*)?(\d[\d,]*(?:\.\d+)?|[一二两三四五六七八九十]+)万([一二三四五六七八九])?|(?:RM\s*)[\d,]+|\b\d{5,8}\b/i;
  const explicitBudget = text.match(/正式(?:把)?预算(?:上限)?改(?:成|为)(.*)/);
  const budget = explicitBudget ? explicitBudget[1].match(moneyPattern) : capture(moneyPattern, price ? '车辆价格' : '预算金额');
  if (budget && explicitBudget) evidence.push({ text: budget[0], label: '正式预算' });
  if (budget) patch.budget = budget[1] ? Math.round(number(budget[1].replaceAll(',', '')) * 10000 + (digits[budget[2]] ?? 0) * 1000) : Number(budget[0].replace(/RM|[\s,]/gi, ''));
  const seats = capture(/(至少|最少|正好|最多)?\s*([一二两三四五六七八九十]|\d{1,2})座/, '座位数');
  if (seats && !/不要替我限制|不要再问|也可以/.test(text)) {
    if (seats[1] === '最多') return { kind: 'clarify', patch: {}, evidence, question: '你希望正好几座，或至少几座？' };
    patch.seats = { op: /至少|最少/.test(seats[1] ?? '') ? '>=' : '=', count: number(seats[2]) };
  }
  const power = capture(/非插电混动|普通混动|插电混动|纯电(?:动)?|PHEV\b|HEV\b|BEV\b|汽油|柴油/i, '动力');
  if (power) patch.power = ({ 非插电混动: 'HEV', 普通混动: 'HEV', 插电混动: 'PHEV', 纯电: 'BEV', 纯电动: 'BEV' })[power[0]] ?? power[0].toUpperCase();
  const body = capture(/车身(?:类型)?不限|SUV\s*(?:或者|或|和)\s*MPV|MPV\s*(?:或者|或|和)\s*SUV|SUV|MPV|轿车/i, '车身');
  if (body) {
    const values = body[0].toUpperCase().match(/SUV|MPV|轿车/g);
    if (/偏好.*取消|取消.*偏好/.test(text)) {
      patch.preference = null;
      if (/车身(?:类型)?不限/.test(text)) patch.body = null;
    } else if (/优先|偏好/.test(text) && values) {
      patch.preference = values[0];
      if (/车身(?:类型)?不限/.test(text)) patch.body = null;
    } else {
      patch.body = values;
    }
  }
  const result = (kind, extra = {}) => ({ kind, patch: {}, evidence, ...extra });
  const car = fixtures.cars.find(([, name]) => text.replaceAll(' ', '').includes(name.replaceAll(' ', '')));
  if (price) {
    const referenced = car ?? (budget && fixtures.cars.find(([, , value]) => value === patch.budget));
    return referenced ? result('lookup', { target: referenced[0], gap: /超出/.test(text) })
      : result('clarify', { question: '你想查哪一款车型的价格？' });
  }
  if (letter && !/不用|不考虑|拒绝/.test(text)) return result('accept', { proposal: letter });
  if (/按你说的改|同意.+方案/.test(text)) {
    return context.pending.length === 1 ? result('accept', { proposal: context.pending[0].id }) : result('clarify');
  }
  if (/假设.*取消.*正式|正式.*改/.test(text) && Object.keys(patch).length) return result('update', { patch });
  if (/预算.*方案不用|不考虑加预算/.test(text)) return result('reject', { proposal: context.pending.find(p => p.patch.budget)?.id });
  if (/对吧[？?]?$|八座也可以|暂时就按|保持这样|还是MPV优先|先作为候选/.test(text)) return result('keep');
  if (undo) return result('undo', { patch, fields: /动力/.test(text) ? ['power'] : /预算/.test(text) ? ['budget'] : [] });
  if (correction && patch.budget && !/如果/.test(text)) return result('update', { patch });
  if (/只是问问|只是了解一下|先别改/.test(text) && !/如果|假设/.test(text)) return result('keep');
  if (comparison && Object.keys(patch).length) return result('preview', { patch });
  if (comparison) return result('clarify', { question: '你想试查哪一项新条件？' });
  if (Object.keys(patch).length) return result('update', { patch });
  if (/有什么|符合|查车|推荐|有哪些|帮我找|看看车|买车/.test(text)) return result('query');
  if (hold) return result('keep');
  return result('clarify', { question: '你想查车、修改条件，还是试查一个新条件？' });
}

const prompt = `你负责理解购车聊天中的最新一句。只输出 JSON，包含 kind、patch 以及适用的 proposal、fields、question、target、gap。
客户可以说中文或英文。question、basis 和 evidence 的 label 按输入中的 locale 写，en 用英文，zh 用中文。evidence 的 text 保留客户原话。
同时输出 basis，用一句简短中文说明判断所依据的客户原话或前文信息。evidence 为最多三个 {text,label}，text 必须逐字来自本轮原话，label 是对应条件。不要输出推理过程。
kind: update 确定修改，preview 假设试查，query 按现有条件找车，lookup 看某款车资料，clarify 澄清指代，keep 保留条件，undo 撤回修改，accept/reject 接受或取消方案。
patch 只包含客户本轮明示的改动。budget 是整数令吉上限。seats 的格式为 {"op":"=","count":7}，op 可以是 "="（正好）或 ">="（至少）。power 可以是 BEV（纯电）、PHEV（插电混动）、HEV（非插电混动）、汽油、柴油。body 是 SUV、MPV、轿车的数组，preference 是一个车身类型。null 表示明确清除字段。未提到的字段直接省略。
例：最多十万，七座纯电 → {"kind":"update","patch":{"budget":100000,"seats":{"op":"=","count":7},"power":"BEV"},"basis":"客户明确给出预算、座位和动力。"}
例：如果到十二万呢 → {"kind":"preview","patch":{"budget":120000},"basis":"客户用了‘如果’，金额只用于本次查询。"}
Example (locale en): What if I raised my budget to RM 120,000? → {"kind":"preview","patch":{"budget":120000},"basis":"What if signals a temporary search."}
例：先别改，我只是了解一下 → {"kind":"keep","patch":{}}
例：预算还是十一万，其他不动 → {"kind":"update","patch":{"budget":110000}}
例：撤回刚才动力那项 → {"kind":"undo","patch":{},"fields":["power"]}
例：我想看车 → {"kind":"query","patch":{}}
有两个待选方案且客户没说选哪个 → {"kind":"clarify","patch":{}}
指定候选车的详情时，target 取 candidates 中的 id，询问超出预算多少时 gap=true。禁止编造未给出的车辆。不要生成 SQL。`;

const cloudModel = process.env.CAPSTONE_OPENROUTER_MODEL || 'openrouter/free';
export function configuredModel() {
  if (process.env.CAPSTONE_LOCAL_MODEL_URL) return { url:process.env.CAPSTONE_LOCAL_MODEL_URL, name:'Qwen2.5-1.5B-Instruct', local:true };
  if (process.env.OPENROUTER_API_KEY) {
    if (cloudModel !== 'openrouter/free' && !cloudModel.endsWith(':free')) throw Error('OpenRouter 只允许免付费模型。');
    return { url:'https://openrouter.ai/api/v1/chat/completions', name:cloudModel, apiKey:process.env.OPENROUTER_API_KEY, local:false };
  }
  if (process.env.GROQ_API_KEY) {
    return { url:'https://api.groq.com/openai/v1/chat/completions', name:'qwen/qwen3.8-27b',
      apiKey:process.env.GROQ_API_KEY, options:{ reasoning_effort:'none', max_completion_tokens:360 }, local:false };
  }
  return null;
}

export async function modelIntent(text, context, model) {
  const { candidates, state, pending, history, locale } = context;
  const response = await fetch(model.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(model.apiKey && { Authorization:'Bearer '+model.apiKey }) },
    body: JSON.stringify({
      model:model.name, temperature:0,
      messages:[{ role:'system',content:prompt }, { role:'user',content:JSON.stringify({ state, pending, history:history.slice(-2), candidates, latest:text, locale }) }],
      response_format:{ type:'json_object' }, ...(model.options ?? {max_tokens:360}),
    }),
    signal: AbortSignal.timeout(model.local ? 45000 : 20000),
  });
  if (!response.ok) throw Error('模型请求失败（HTTP ' + response.status + '）。');
  const payload = await response.json();
  const output = payload.choices?.[0]?.message?.content;
  if (!output) throw Error('模型没有提供可用的结构化结果。');
  return { output, usage:payload.usage, resolvedModel:payload.model };
}

export function validateIntent(value, text) {
  const { kind, question, proposal, target, gap, usage } = value;
  if (!['update','preview','keep','query','clarify','accept','reject','undo','lookup','promotion'].includes(kind)) throw Error('意图类型无效');
  const evidence = Array.isArray(value.evidence) ? value.evidence.slice(0,8).filter(item =>
    typeof item?.text === 'string' && item.text.trim() && text.includes(item.text) &&
    typeof item.label === 'string' && item.label.length <= 35) : [];
  const patch = ['update','preview','undo'].includes(kind) ? checkPatch(value.patch ?? {}) : {};
  const fields = Array.isArray(value.fields) ? value.fields.filter(field => ['budget','seats','power','body','preference'].includes(field)) : [];
  return { kind, patch, evidence, fields, proposal: ['A','B'].includes(proposal) ? proposal : null,
    target: typeof target==='string' && vehicleName(target) ? target : null,
    question: typeof question === 'string' ? question.slice(0,200) : null, gap: gap === true, usage };
}

export function guardModelIntent(intent, parsed, text, candidates) {
  const subject = {
    budget:/预算|令吉|RM|\d+万|[一二三四五六七八九十两]万|budget|\d+k\b|thousand/i,
    seats:/座|乘员|坐得下|[一二三四五六七八九十\d]人|seats?|seater/i,
    power:/纯电|混动|汽油|柴油|油车|电车|\b(?:BEV|HEV|PHEV|electric|hybrid|gasoline|petrol|diesel)\b/i,
    body:/车身|SUV|MPV|轿车|两厢|三厢|越野|商务车|sedan|body style/i,
    preference:/优先|偏好|最好|更想|倾向|prefer|ideally/i,
  };
  const explicitPatch = Object.fromEntries(Object.entries(intent.patch).filter(([field])=>subject[field].test(text)));
  if (intent.kind==='lookup' && !candidates.some(candidate=>candidate.id===intent.target)) {
    return { ...intent, kind:'clarify', target:null, question:'请告诉我想看的车型名称，或点击结果里的车辆卡。' };
  }
  if (parsed.kind==='preview') {
    return { ...intent, kind:'preview', patch:{ ...explicitPatch, ...parsed.patch } };
  }
  if (intent.kind==='update' || intent.kind==='preview' || intent.kind==='undo') {
    // When a literal is unambiguous, use its normalized value rather than a model guess.
    for (const field of ['budget','seats']) {
      if (Object.hasOwn(parsed.patch,field) && (parsed.kind===intent.kind || parsed.kind==='update')) explicitPatch[field]=parsed.patch[field];
    }
    return { ...intent, patch:explicitPatch };
  }
  return intent;
}
