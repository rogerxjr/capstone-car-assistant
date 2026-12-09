const sellers = {
  HONDA: { label:'Honda Malaysia 活动页', labelEn:'Honda Malaysia campaigns', url:'https://www.honda.com.my/happening' },
  TOYOTA: { label:'Toyota Malaysia 优惠页', labelEn:'Toyota Malaysia promotions', url:'https://www.toyota.com.my/en/promotions.html' },
  PROTON: { label:'PROTON Malaysia 优惠页', labelEn:'PROTON Malaysia offers', url:'https://www.proton.com/offers' },
};

export function offerLinks(car) {
  const market = { label:'CARSOME Malaysia 实车列表', labelEn:'CARSOME Malaysia listings', url:'https://www.carsome.my/buy-car' };
  if (car?.source!=='jpj') return [market];
  const brand = sellers[car.maker];
  const links = brand ? [brand,market] : [market];
  if (car.name==='HONDA CITY') {
    links.splice(1,0,{label:'Honda City 官方车型价目表',labelEn:'Official Honda City price list',url:'https://www.honda.com.my/model/city/pricing'});
  }
  return links;
}
