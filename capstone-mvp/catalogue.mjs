import { DatabaseSync } from 'node:sqlite';
import { fixtures, inventory, references } from './inventory.mjs';
import { vehicleTitle } from './locale.mjs';
export { fixtures };

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE vehicles (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, price_rm INTEGER NOT NULL,
  seats INTEGER, powertrain TEXT, body TEXT, year INTEGER, odometer INTEGER, transmission TEXT, color TEXT, lab INTEGER);
  CREATE INDEX vehicle_filter_idx ON vehicles(body,powertrain,seats,price_rm);
  CREATE TABLE model_reference (id TEXT PRIMARY KEY, name TEXT, maker TEXT, registrations INTEGER, fuels TEXT);`);
const insert = db.prepare('INSERT INTO vehicles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
const insertReference = db.prepare('INSERT INTO model_reference VALUES (?, ?, ?, ?, ?)');
const names = inventory.map(([id,name]) => ({ id,name }));
db.exec('BEGIN');
for (const car of inventory) insert.run(...car);
for (const [index, [maker, model, count, fuels]] of references.models.entries()) {
  const id = 'J' + (index+1);
  const name = maker + ' ' + model;
  insertReference.run(id, name, maker, count, JSON.stringify(fuels));
  names.push({ id, name });
}
db.exec('COMMIT');
db.exec('PRAGMA query_only = ON');
export const counts = { inventory: inventory.length, reference: references.models.length };
const normalize = text => text.toUpperCase().replace(/宝马|奔驰|丰田|本田|马自达|路虎/g, brand =>
  ({ 宝马:'BMW ', 奔驰:'MERCEDES BENZ ', 丰田:'TOYOTA ', 本田:'HONDA ', 马自达:'MAZDA ', 路虎:'LAND ROVER ' })[brand])
  .replace(/[\s‐-―-]/g, '');
const namesById = new Map(names.map(item => [item.id, item.name]));
const indexedNames = names.flatMap(item=>[...new Set([item.name,vehicleTitle('en',item.name)])]
  .map(name=>({...item,key:normalize(name)}))).sort((a,b)=>b.key.length-a.key.length);

export function mentionedVehicles(text, labOnly = false) {
  const normal = normalize(text);
  const hits = [];
  const ranges = [];
  for (const item of indexedNames) {
    if (labOnly && !item.id.startsWith('V')) continue;
    if (hits.some(match=>match.id===item.id)) continue;
    const index = normal.indexOf(item.key);
    const end = index + item.key.length;
    if (index < 0 || /[0-9]/.test(normal[end] ?? '') || ranges.some(([left,right])=>index<right && end>left)) continue;
    ranges.push([index,end]);
    hits.push({ id:item.id, name:item.name, index });
  }
  return hits.sort((a,b)=>a.index-b.index).slice(0,3).map(({id,name})=>({id,name}));
}

export function vehicleName(id) {
  return namesById.get(id);
}

export const emptyState = { budget: null, seats: null, power: null, body: null, preference: null };
export const powers = ['BEV', 'PHEV', 'HEV', '汽油', '柴油'];
export const bodies = ['SUV', 'MPV', '轿车'];

export function checkPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('条件格式无效');
  const allowed = {
    budget: value => Number.isSafeInteger(value) && value > 0 && value <= 10000000,
    seats: value => ['=', '>='].includes(value.op) && Number.isInteger(value.count) && value.count >= 2 && value.count <= 12,
    power: value => powers.includes(value),
    body: value => Array.isArray(value) && value.length > 0 && value.every(body => bodies.includes(body)),
    preference: value => bodies.includes(value),
  };
  return Object.fromEntries(Object.entries(patch).map(([field, value]) => {
    if (!Object.hasOwn(allowed, field) || (value !== null && !allowed[field](value))) throw Error('条件值无效');
    if (field === 'seats' && value !== null) return [field, { op: value.op, count: value.count }];
    if (field === 'body' && value !== null) return [field, [...new Set(value)].sort()];
    return [field, value];
  }));
}

export function runQuery(state, target, lab = false, offset = 0) {
  if (target?.startsWith('J')) {
    const sql = 'SELECT id, name, maker, registrations, fuels FROM model_reference WHERE id = ?;';
    const started = performance.now();
    const row = db.prepare(sql).get(target);
    const durationMs = performance.now()-started;
    return { sql, params:[target], durationMs, total:row ? 1 : 0, rows: row ? [{id:row.id,name:row.name,maker:row.maker,
      registrations:row.registrations, fuels:JSON.parse(row.fuels), source:'jpj', period:references.from+' 至 '+references.through,
      url:references.url }] : [] };
  }
  const predicates = [];
  const params = [];
  function add(predicate, ...values) {
    predicates.push(predicate);
    params.push(...values);
  }
  if (target) {
    add('id = ?', target);
  } else {
    if (lab) add('lab = 1');
    if (state.budget !== null) add('price_rm <= ?', state.budget);
    if (state.seats) add(state.seats.op === '>=' ? 'seats >= ?' : 'seats = ?', state.seats.count);
    if (state.power) add('powertrain = ?', state.power);
    if (state.body) add('body IN (' + state.body.map(() => '?').join(', ') + ')', ...state.body);
  }
  let sql = 'SELECT id, name, price_rm, seats, powertrain, body, year, odometer, transmission, color, COUNT(*) OVER () AS total\nFROM vehicles';
  if (predicates.length) sql += '\nWHERE ' + predicates.join('\n  AND ');
  if (!target && state.preference) {
    sql += '\nORDER BY CASE WHEN body = ? THEN 0 ELSE 1 END, price_rm, id';
    params.push(state.preference);
  } else {
    sql += '\nORDER BY price_rm, id';
  }
  if (!lab && !target) {
    sql += '\nLIMIT 8';
    if (offset) {
      sql += ' OFFSET ?';
      params.push(offset);
    }
  }
  sql += ';';
  const started = performance.now();
  const found = db.prepare(sql).all(...params);
  const durationMs = performance.now()-started;
  return { sql, params, offset, durationMs, total:found[0]?.total ?? 0, rows:found.map(({total,...row})=>({...row,source:'simulation'})) };
}

export const money = value => 'RM ' + value.toLocaleString('en-MY');
export const powerName = value => ({ BEV: '纯电', PHEV: '插电混动', HEV: '非插电混动' }[value] || value);
