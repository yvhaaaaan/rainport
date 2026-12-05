// A part's serial travels with the asset through refits, transfers and race replays.
// Offset successive groups of three so regular minting patterns also vary the bodywork.
export function partVariant(serial){
  const n=Number(serial)-1;
  return Number.isSafeInteger(n)&&n>=0?(n%3+Math.floor(n/3)%3)%3:0;
}

export const partStyles=[
  [],
  ['双腔椭滤','横流长歧管','八喉短栈'],
  ['皮带增压','并联双涡轮','赛用长喇叭'],
  ['深唇五辐','锻造分叉','涡扇刀锋'],
  ['穿孔拉力盘','交叉网辐','三叶宽辐'],
  ['燕尾短翼','桥架短翼','鸥翼短翼'],
  ['双层赛道翼','鹅颈悬吊翼','三联耐力翼'],
  ['拉丝裸铝','翻边铝皮','开孔铝皮'],['哑灰复材','窄边复材','通风复材'],
  ['红织带双座','蓝织带双座','石墨双座'],['红色桶椅','蓝色桶椅','石墨桶椅'],
  ['短比双出','短比加强冷却','短比快响'],['长比四出','长比加强冷却','长比快响'],
];
export const partStyleName=(model,serial)=>partStyles[model]?.[partVariant(serial)]??'';

export const partCondition=(model,variant)=>model===4&&variant===0?'采石场泥痕':model===5&&variant===2?'港区积尘':'';
