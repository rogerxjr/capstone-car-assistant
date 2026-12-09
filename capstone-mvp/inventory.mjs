import { readFileSync } from 'node:fs';

export const fixtures = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url), 'utf8'));
export const references = JSON.parse(readFileSync(new URL('./jpj-models.json', import.meta.url), 'utf8'));

const exampleSpecs = [
  [2022, 41000, '自动', '银色'], [2023, 31000, '自动', '白色'],
  [2024, 18500, '单速', '深蓝'], [2024, 21300, '自动', '白色'],
  [2025, 9200, '单速', '银色'], [2023, 49300, '自动', '黑色'],
  [2022, 42000, '自动', '白色'], [2023, 35600, '自动', '石墨灰'],
  [2024, 21400, '单速', '银色'], [2023, 18500, '自动', '白色'],
  [2025, 10600, '单速', '白色'], [2023, 32500, '自动', '深蓝'],
];
const originals = fixtures.cars.map((car, index) => [...car, ...exampleSpecs[index], 1]);
const brands = ['澜川', '新屿', '栖野', '云帆', '远澄', '棠泽', '溪行'];
const families = [
  ['S', 5, '汽油', '轿车', 54000], ['H', 5, 'HEV', 'SUV', 81000],
  ['E', 5, 'BEV', 'SUV', 99000], ['M', 7, '汽油', 'MPV', 79000],
  ['P', 7, 'PHEV', 'MPV', 105000], ['D', 7, '柴油', 'SUV', 100000],
  ['Q', 7, 'BEV', 'SUV', 119000], ['V', 8, 'BEV', 'MPV', 135000],
  ['T', 5, '汽油', 'SUV', 64000], ['L', 5, 'BEV', '轿车', 85000],
  ['R', 7, 'HEV', 'SUV', 100000], ['C', 5, 'HEV', '轿车', 66000],
];
const generated = Array.from({ length: 588 }, (_, index) => {
  const brand = brands[index % brands.length];
  const [series, seats, power, body, base] = families[Math.floor(index / brands.length) % families.length];
  const trim = Math.floor(index / (brands.length * families.length));
  const year = 2019 + trim;
  const price = base + trim * 4800 + (index % brands.length) * 1100;
  const odometer = Math.max(3800, 77000 - trim * 10300 + (index % brands.length) * 900);
  const color = ['白色','银色','深蓝','黑色'][index % 4];
  return ['S' + String(index+1).padStart(3,'0'), brand + ' ' + series + (trim+1),
    price, seats, power, body, year, odometer, power==='BEV'?'单速':'自动', color, 0];
});

export const inventory = [...originals, ...generated];
