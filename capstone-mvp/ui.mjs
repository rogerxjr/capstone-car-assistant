import { copy, localeOf, localeStorageKey, term, vehicleTitle } from './locale.mjs';

const get = id => document.getElementById(id);
const money = amount => 'RM '+amount.toLocaleString('en-MY');
const welcome = get('welcome');
const conversation = get('conversation');
const textarea = get('message');
const sendButton = get('composer').querySelector('button[type=submit]');
let sessionId = crypto.randomUUID();
let busy = false;
let savedLocale;
try { savedLocale = localStorage.getItem(localeStorageKey); } catch {}
let locale = localeOf(savedLocale);
let counts;
let records = [];
const words = () => copy[locale];

function el(tag, text, cls) {
  const node=document.createElement(tag);
  if(text !== undefined) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function stateValue(key,value) {
  if(value==null) return key==='preference' ? words().noPreference : words().unrestricted;
  if(key==='budget') return money(value);
  if(key==='seats') return words().seats(value.count,value.op);
  if(key==='body') return value.map(item=>term(locale,item)).join(' / ');
  return term(locale,value);
}
function updateNote(node,turn) {
  node.replaceChildren();
  node.classList.toggle('preview',turn?.kind==='preview');
  if(turn?.kind==='preview') {
    node.append(el('strong',words().preview),el('p',words().previewNote));
  } else if(turn?.changed.length) {
    node.append(el('strong',words().updated));
    const list=el('ul');
    for(const key of turn.changed) {
      const was=turn.before[key];
      const now=stateValue(key,turn.state[key]);
      list.append(el('li',words().fields[key]+' '+(was==null?now:stateValue(key,was)+' → '+now)));
    }
    node.append(list);
  }
  node.hidden=!node.hasChildNodes();
}
function profile(turn) {
  const list = get('conditions');
  const past = get('change');
  updateNote(past,turn);
  list.replaceChildren();
  for(const [key,name] of Object.entries(words().fields)) {
    const row=el('div',undefined,turn?.changed.includes(key)?'changed':undefined);
    row.append(el('dt',name),el('dd',turn?stateValue(key,turn.state[key]):words().unset));
    list.append(row);
  }
}
function message(role,text,cls) {
  const node=el('div',undefined,'message '+cls);
  node.append(el('span',role,'role'),el('p',text,'bubble'));
  conversation.append(node);
  return node;
}
function factList(pairs) {
  const dl=el('dl');
  for(const [field,value] of pairs) {
    const row=el('div');
    row.append(el('dt',field),el('dd',value));
    dl.append(row);
  }
  return dl;
}
function vehicleCard(car,isDetails) {
  const card=el('article',undefined,'vehicle');
  const t=words();
  const name=vehicleTitle(locale,car.name);
  card.append(el('h3',name));
  if(car.source==='jpj') {
    card.append(el('p',t.registered,'sub'),
      factList([[t.period,locale==='en'?car.period.replace(' 至 ',' to '):car.period],[t.registrations,car.registrations.toLocaleString('en-MY')],
        [t.fuel,car.fuels.map(fuel=>term(locale,fuel)).join(' / ')||t.unverified],[t.priceAndSpecs,t.unavailable]]));
    const link=el('a',t.source);
    link.href=car.url;link.target='_blank';link.rel='noopener noreferrer';card.append(link);
    return card;
  }
  const price=el('p',money(car.price_rm),'price');
  price.append(el('small',t.prices));
  card.append(price,el('p',[
    t.modelYear(car.year),t.seatsShort(car.seats),term(locale,car.powertrain),term(locale,car.body),
  ].join(' · '),'sub'));
  if(isDetails) {
    card.append(factList([[t.odometer,car.odometer.toLocaleString('en-MY')+' km'],[t.transmission,term(locale,car.transmission)],[t.color,term(locale,car.color)]]));
  } else {
    const details=el('button',t.details,'details');
    details.type='button';
    details.addEventListener('click',()=>send(words().askDetails(vehicleTitle(locale,car.name)),car.id));
    card.append(details);
  }
  return card;
}
function showReply(turn) {
  const node=message(words().brand,turn.reply,'assistant');
  const note=el('div',undefined,'update mobile-update');
  updateNote(note,turn);
  node.append(note);
  if(turn.cars.length) {
    const grid=el('div',undefined,'results');
    for(const car of turn.cars) grid.append(vehicleCard(car,turn.kind==='lookup'));
    node.append(grid);
  }
  if(['update','preview','query','accept','undo'].includes(turn.kind)) {
    for(const button of conversation.querySelectorAll('.more')) button.remove();
  }
  if(turn.more) {
    const more=el('button',words().more,'details more');
    more.type='button';
    more.addEventListener('click',()=>send(words().askMore));
    node.append(more);
  }
  if(turn.links?.length) {
    const links=el('div',undefined,'external-links');
    for(const {label,labelEn,url} of turn.links) {
      const link=el('a',locale==='en'?labelEn:label,'button-link secondary');
      link.href=url;
      link.target='_blank';
      link.rel='noopener noreferrer';
      links.append(link);
    }
    node.append(links);
  }
}
function refresh() {
  sendButton.disabled=busy;
  get('reset').disabled=busy;
  get('language').disabled=busy;
  for(const button of conversation.querySelectorAll('button')) button.disabled=busy;
}
const scrollEnd=()=>{ conversation.scrollTop=conversation.scrollHeight; };
async function send(text,vehicleId) {
  const value=text.trim();
  if(busy || !value) return;
  busy=true;
  welcome.remove();
  const customer=message(words().you,value,'customer');
  const waiting=message(words().brand,words().waiting,'waiting');
  refresh();
  scrollEnd();
  try {
    const response=await fetch('/api/turn',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:sessionId,text:value,vehicleId,locale}),
    });
    const turn=await response.json();
    if(!response.ok) throw Error(turn.error);
    waiting.remove();
    records.push({text:value,turn});
    showReply(turn);
    profile(turn);
  } catch(error) {
    waiting.remove();
    records.push({text:value});
    message(words().brand,words().retry,'error');
    if(!textarea.value) textarea.value=value;
  } finally {
    busy=false;
    if (savedLocale && savedLocale!==locale) {
      locale=localeOf(savedLocale);
      renderLocale();
    } else {
      conversation.scrollTop+=customer.getBoundingClientRect().top-conversation.getBoundingClientRect().top-16;
    }
    refresh();
  }
}
get('composer').addEventListener('submit',event=>{
  event.preventDefault();
  const text=textarea.value;
  if(busy || !text.trim()) return;
  textarea.value='';
  send(text);
});
textarea.addEventListener('keydown',event=>{
  if(event.key==='Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    get('composer').requestSubmit();
  }
});
for(const [index,button] of [...welcome.querySelectorAll('button')].entries()) {
  button.addEventListener('click',()=>send(words().prompts[index]));
}
function renderLocale() {
  const t=words();
  document.documentElement.lang=locale==='en'?'en':'zh-CN';
  document.title=t.brand;
  const switcher=get('language');
  switcher.textContent=locale==='en'?'中文':'English';
  switcher.lang=locale==='en'?'zh-CN':'en';
  textarea.placeholder=t.placeholder;
  for(const node of [document,welcome]) {
    for(const target of node.querySelectorAll('[data-copy]')) target.textContent=t[target.dataset.copy];
    for(const target of node.querySelectorAll('[data-aria]')) target.setAttribute('aria-label',t[target.dataset.aria]);
  }
  if(counts) get('catalogue').textContent=t.size(counts.inventory,counts.reference);
  if(records.length) {
    conversation.replaceChildren();
    for(const record of records) {
      message(t.you,record.text,'customer');
      if(record.turn) showReply(record.turn);
      else message(t.brand,t.retry,'error');
    }
    scrollEnd();
  }
  profile(records.findLast(record=>record.turn)?.turn);
}

get('language').addEventListener('click',()=>{
  locale=locale==='en'?'zh':'en';
  savedLocale=locale;
  try { localStorage.setItem(localeStorageKey,locale); } catch {}
  renderLocale();
});
window.addEventListener('storage',event=>{
  if(event.key!==localeStorageKey || !event.newValue) return;
  savedLocale=localeOf(event.newValue);
  if (!busy) {
    locale=savedLocale;
    renderLocale();
  }
});
get('reset').addEventListener('click',()=>{
  sessionId=crypto.randomUUID();
  records=[];
  textarea.value='';
  conversation.replaceChildren(welcome);
  profile();
  refresh();
  textarea.focus();
});
renderLocale();
try {
  const response=await fetch('/api/catalogue');
  if(response.ok) {
    counts=await response.json();
    if(!savedLocale && !busy && !records.length) locale=localeOf(counts.defaultLocale);
    if(!busy) renderLocale();
  }
} catch {}
