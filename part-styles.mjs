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
  ['双层赛道翼','鹅颈悬吊翼','三联耐力翼']
];
export const partStyleName=(model,serial)=>partStyles[model]?.[partVariant(serial)]??'';
