import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fixtures, runQuery, emptyState } from './catalogue.mjs';

process.env.CAPSTONE_TEST = '1';
process.env.CAPSTONE_OFFLINE = '1';
process.env.CAPSTONE_ADMIN_TOKEN = 'test-admin-only';
process.env.CAPSTONE_ADMIN_PASSWORD = 'local-check-only';
const { server } = await import('./server.mjs');
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base = 'http://127.0.0.1:' + server.address().port;
function session(id=randomUUID(),lab=true) {
  return async (text, fault = false, locale = 'zh') => {
    const response = await fetch(base + (lab ? (fault?'/api/lab/fault':'/api/lab/turn') : '/api/turn'), {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,text,locale}),
    });
    const data = await response.json();
    assert.equal(response.status,200,data.error);
    return data;
  };
}
async function scenario(id) {
  const turn = session();
  const results = [];
  for (const text of fixtures.scenarios.find(item=>item.id===id).messages) results.push(await turn(text));
  return results;
}
try {
  const d02 = await scenario('D02');
  assert.equal(d02[1].state.budget,100000);
  assert.equal(d02[1].queried.budget,120000);
  assert.deepEqual(d02[1].query.params,[120000,7,'BEV']);
  assert.deepEqual(d02[1].query.rows.map(row=>row.id),['V05']);
  assert.match(d02[1].query.sql,/price_rm <= \?/);
  assert.equal(d02[3].state.budget,110000);
  assert.match(d02[4].reply,/8,000/);
  assert.equal(d02[4].query.rows[0].id,'V05');
  assert.equal(d02[5].state.budget,110000);

  const d05 = await scenario('D05');
  assert.equal(d05[2].state.power,'PHEV');
  assert.equal(d05[3].state.budget,120000);
  assert.equal(d05[3].state.power,'BEV');
  assert.deepEqual(d05[3].changed,['power']);

  const d06 = await scenario('D06');
  assert.equal(d06[3].state.budget,100000);
  assert.deepEqual(d06[4].query.rows.map(row=>row.id),['V01','V08']);
  assert.equal(d06[4].state.budget,100000);
  assert.equal(d06[5].state.budget,90000);

  const d07 = await scenario('D07');
  assert.equal(d07[1].kind,'clarify');
  assert.equal(d07[1].query,null);
  assert.deepEqual(d07[1].state,d07[0].state);
  assert.deepEqual(d07[2].changed,['power']);
  assert.equal(d07[2].state.power,'PHEV');
  assert.equal(d07[4].query.rows[0].id,'V04');

  const d08 = await scenario('D08');
  assert.equal(d08[0].query.rows[0].id,'V11');
  assert.deepEqual(d08[2].queried.body,['MPV']);
  assert.equal(d08[2].state.body,null);
  assert.deepEqual(d08[5].state.seats,{op:'=',count:7});
  assert.equal(d08[5].state.preference,null);
  assert.deepEqual(d08[5].query.rows.map(row=>row.id),['V05']);

  const recover = session();
  const inputs = fixtures.scenarios.find(item=>item.id==='R01').messages;
  await recover(inputs[0]);
  await recover(inputs[1]);
  const fault = await recover('',true);
  assert.equal(fault.kind,'fault');
  assert.equal(fault.state.budget,120000);
  const restored = await recover(inputs[2]);
  assert.equal(restored.state.budget,100000);
  assert.deepEqual(restored.changed,['budget']);
  assert.deepEqual(restored.query.rows,[]);

  const unknown = runQuery({...emptyState,budget:100000,seats:{op:'>=',count:7},power:'汽油',body:['SUV']});
  assert.deepEqual(unknown.rows,[]);

  const id = randomUUID();
  const user = session(id,false);
  const first = await user('十万令吉以内，想找一辆五座 SUV。');
  assert(first.total > first.cars.length);
  assert.equal(first.cars.length,8);
  assert(first.cars.every(car=>car.price_rm<=100000 && car.seats===5 && car.body==='SUV'));
  assert.equal(first.query,undefined);
  assert.equal(first.mode,undefined);
  assert.equal(first.timing,undefined);
  const more=await user('查看更多');
  assert.equal(more.total,first.total);
  assert(more.cars.every(car=>first.cars.every(previous=>previous.id!==car.id)));
  assert.deepEqual(more.state,first.state);
  const detail = await user('看下岚星 E5的信息');
  assert.equal(detail.kind,'lookup');
  assert.equal(detail.cars[0].id,'V03');
  assert.equal(detail.cars[0].odometer,18500);
  assert.deepEqual(detail.state,first.state);
  const followUp = await user('这款车多少公里？');
  assert.equal(followUp.cars[0].id,'V03');
  const reference = await user('查一下 Honda City 的信息');
  assert.equal(reference.cars[0].source,'jpj');
  assert(reference.cars[0].registrations>0);
  assert.equal(reference.cars[0].price_rm,undefined);
  const promo = await user('这张不错，有什么优惠吗？');
  assert.equal(promo.kind,'promotion');
  assert.deepEqual(promo.state,first.state);
  assert(promo.links.some(link=>link.url==='https://www.honda.com.my/happening'));
  assert.equal(promo.queries,undefined);
  const testCar = await user('看下岚星 E5');
  const samplePromo = await user('这款能便宜一点吗？');
  assert.equal(testCar.cars[0].id,'V03');
  assert.match(samplePromo.reply,/示例车型/);
  assert.deepEqual(samplePromo.links.map(link=>link.url),['https://www.carsome.my/buy-car']);
  const update = await user('预算改成九万，其他都不变');
  assert.deepEqual(update.changed,['budget']);
  assert.equal(update.state.budget,90000);
  assert.deepEqual(update.state.seats,{op:'=',count:5});
  const endpoint = base+'/api/admin/sessions/'+id;
  assert.equal((await fetch(endpoint)).status,401);
  const logIn = password=>fetch(base+'/api/admin/login',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password}),
  });
  assert.equal((await logIn('wrong')).status,401);
  const login=await logIn('local-check-only');
  assert.equal(login.status,200);
  const setCookie=login.headers.get('set-cookie');
  assert.match(setCookie,/HttpOnly/);
  assert.match(setCookie,/SameSite=Strict/);
  const authenticated={headers:{Cookie:setCookie.split(';')[0]}};
  const recent=await (await fetch(base+'/api/admin/sessions',authenticated)).json();
  assert.equal(recent[0].id,id);
  assert.equal(recent[0].turns,9);
  const audit = await (await fetch(endpoint,{headers:{Authorization:'Bearer test-admin-only'}})).json();
  assert.match(audit[0].query.sql,/SELECT/);
  assert.deepEqual(audit[0].query.params,[100000,5,'SUV']);
  assert.equal(audit[0].timing.modelMs,null);
  assert(audit[0].timing.totalMs>=audit[0].timing.intentMs);
  assert(audit[0].timing.totalMs>=audit[0].timing.sqlMs);
  assert.equal(audit[0].timing.sqlMs,audit[0].queries[0].durationMs);
  assert.equal(audit[5].interest.vehicle,'HONDA CITY');
  assert.match(audit[5].queries[0].sql,/model_reference/);
  assert.equal((await fetch(base+'/api/admin/logout',{ ...authenticated,method:'POST' })).status,200);
  assert.equal((await fetch(endpoint,authenticated)).status,401);
  const counts = await (await fetch(base+'/api/catalogue')).json();
  assert.deepEqual(counts, { inventory:600, reference:568, defaultLocale:'zh' });
  const english=session(randomUUID(),false);
  const search=await english('Show me a five-seat SUV under RM 100,000.',false,'en');
  assert.equal(search.state.budget,100000);
  assert.deepEqual(search.state.seats,{op:'=',count:5});
  assert.deepEqual(search.state.body,['SUV']);
  assert.match(search.reply,/sample vehicles match/);
  const page=await english('Show me more vehicles',false,'en');
  assert(page.cars.every(car=>search.cars.every(earlier=>earlier.id!==car.id)));
  const preview=await english('What if my budget were RM 120,000?',false,'en');
  assert.equal(preview.kind,'preview');
  assert.equal(preview.state.budget,100000);
  assert.match(preview.reply,/saved requirements are unchanged/);
  const change=await english('Change my budget to RM 90,000.',false,'en');
  assert.deepEqual(change.changed,['budget']);
  assert.equal(change.state.budget,90000);
  const name=await english('Show me the Lanxing E5.',false,'en');
  assert.equal(name.cars[0].id,'V03');
  assert.match(name.reply,/simulated price/);
  const offer=await english('Does this car have a discount?',false,'en');
  assert.match(offer.reply,/Lanxing E5 is a sample vehicle/);
  assert.equal(offer.links[0].labelEn,'CARSOME Malaysia listings');
  const switched=await english('查车');
  assert.equal(switched.state.budget,90000);
  assert.match(switched.reply,/示例库存/);
  console.log('PASS: lab scenarios, recovery, customer search and details, JPJ, admin, and bilingual chat.');
} finally {
  server.close();
}
