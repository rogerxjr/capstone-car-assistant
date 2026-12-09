const catalogueTerms = {
  BEV:'Battery electric', PHEV:'Plug-in hybrid', HEV:'Non-plug-in hybrid',
  汽油:'Petrol', 柴油:'Diesel', petrol:'Petrol', diesel:'Diesel', electric:'Battery electric',
  hybrid_petrol:'Petrol hybrid', hybrid_diesel:'Diesel hybrid', 轿车:'Sedan',
  自动:'Automatic', 单速:'Single-speed', 白色:'White', 银色:'Silver', 深蓝:'Navy', 黑色:'Black', 石墨灰:'Graphite grey',
};
const termsZh = {
  BEV:'纯电', PHEV:'插电混动', HEV:'非插电混动', petrol:'汽油', diesel:'柴油',
  electric:'纯电', hybrid_petrol:'汽油混动', hybrid_diesel:'柴油混动',
};
const brands = {
  松禾:'Songhe', 岚星:'Lanxing', 澄岳:'Chengyue', 云途:'Yuntu', 澜川:'Lanchuan', 新屿:'Xinyu',
  栖野:'Qiye', 云帆:'Yunfan', 远澄:'Yuancheng', 棠泽:'Tangze', 溪行:'Xixing',
};
export const localeOf = value => value === 'en' ? 'en' : 'zh';
export const localeStorageKey = 'capstone-locale';
export const term = (locale,value) => (locale==='en'?catalogueTerms:termsZh)[value] ?? value;
export const vehicleTitle = (locale,name) => locale==='en' ? name.replace(/^[\p{Script=Han}]+/u,brand=>brands[brand]??brand) : name;

export const copy = {
  zh: {
    brand:'选车助手', mark:'选', actions:'页面操作', reset:'新对话', admin:'管理后台', chat:'购车对话', messages:'聊天消息',
    welcome:'想找一辆什么样的车？', welcomeBody:'告诉我你的预算和用车需求，或者直接问某款车。',
    example1:'十万以内的五座 SUV', example2:'查看岚星 E5', example3:'查 Honda City',
    prompts:['十万令吉以内，想找一辆五座 SUV。','看下岚星 E5 的信息。','查一下 Honda City 的信息。'],
    input:'输入消息', placeholder:'例如：预算改成九万，其他条件照旧', send:'发送',
    privacy:'对话最多保留 7 天，用于演示和评估。', profile:'我的购车条件', profileHint:'想调整时，直接在对话里告诉我。',
    fields:{budget:'预算上限',seats:'座位',power:'动力',body:'车身',preference:'车身偏好'},
    prices:'模拟报价', size:(inventory,reference)=>inventory+' 辆示例库存 · '+reference+' 个马来西亚车型登记参考',
    noPreference:'无', unrestricted:'不限', unset:'待填写', seats:(count,op)=>(op==='>='?'至少 ':'正好 ')+count+' 座',
    seatsShort:count=>count==null?'座位待核实':count+' 座', modelYear:year=>year+' 款',
    preview:'已按新条件试查', previewNote:'你的购车条件保持不变。', updated:'已更新购车条件',
    you:'你', waiting:'正在处理…', retry:'暂时无法处理消息，请再试一次。',
    registered:'马来西亚登记资料', period:'统计期间', registrations:'登记量', fuel:'登记动力',
    unverified:'待核实', priceAndSpecs:'报价与配置', unavailable:'来源未提供', source:'来源　马来西亚 JPJ',
    odometer:'里程', transmission:'变速箱', color:'颜色', details:'查看详情', askDetails:name=>'看下'+name+'的信息。',
    more:'查看更多车辆', askMore:'查看更多',
  },
  en: {
    brand:'Car Shopping Assistant', mark:'C', actions:'Page actions', reset:'New chat', admin:'Admin', chat:'Car shopping chat', messages:'Chat messages',
    welcome:'What kind of car are you looking for?', welcomeBody:'Tell me your budget and what you need, or ask about a specific car.',
    example1:'Five-seat SUVs under RM 100,000', example2:'See Lanxing E5', example3:'Look up Honda City',
    prompts:['Show me a five-seat SUV under RM 100,000.','Show me the Lanxing E5.','Show me the Honda City.'],
    input:'Enter a message', placeholder:'Try “Change my budget to RM 90,000”', send:'Send',
    privacy:'Chats are kept for up to 7 days for demonstration and evaluation.', profile:'My car requirements',
    profileHint:'Tell me in chat if you want to change anything.',
    fields:{budget:'Max budget',seats:'Seats',power:'Powertrain',body:'Body style',preference:'Preferred body style'},
    prices:'Simulated price', size:(inventory,reference)=>inventory+' sample vehicles · '+reference+' Malaysian model references',
    noPreference:'None', unrestricted:'Any', unset:'Not set', seats:(count,op)=>(op==='>='?'At least ':'Exactly ')+count+' seats',
    seatsShort:count=>count==null?'Seats unverified':count+' seats', modelYear:year=>String(year),
    preview:'Searched with temporary conditions', previewNote:'Your saved requirements are unchanged.', updated:'Requirements updated',
    you:'You', waiting:'Working on it…', retry:'The message could not be processed. Please try again.',
    registered:'Malaysian registration data', period:'Period', registrations:'Registrations', fuel:'Recorded powertrain',
    unverified:'Unverified', priceAndSpecs:'Price and specifications', unavailable:'Unavailable from source', source:'Source: Malaysian JPJ',
    odometer:'Mileage', transmission:'Transmission', color:'Color', details:'View details', askDetails:name=>'Show me the '+name+'.',
    more:'See more vehicles', askMore:'Show me more vehicles',
  },
};
