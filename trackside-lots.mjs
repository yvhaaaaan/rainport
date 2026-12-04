// Secondary structures have fixed addresses and leave sightlines onto the six landmarks.
export const lots=[
  ['pit',22,-20,4],['depot',300,53,4],['tanks',535,40,2],
  ['depot',635,35,3],['tanks',965,32,3],['pipe',1058,-22,3],
  ['village',1190,-27,4],['village',1310,34,3],['village',1535,-21,5],
  ['grove',1630,27,6],['village',1735,-38,3],['grove',1850,-29,7],
  ['grove',2335,-32,6],['terminal',2470,-22,4],['pier',2720,24,9],['terminal',2820,-34,2],
  ['rocks',2980,28,5],['grove',3090,-17,8],['rocks',3190,21,6],
  ['grove',3320,-20,6],['rocks',3390,26,5],['rocks',3590,20,7],
  ['grove',3715,-30,9],['rocks',3810,24,7]
];
const cream=0xd2c7a7,iron=0x4b6167,trim=0x728f90;

function gable(b,x,z,w,l,eave,peak,wall,roof){
  b.box(x,eave/2,z,w,eave,l,wall);
  for(const side of [-1,1]){
    const a=x+side*(w/2+.32),near=z-l/2-.37,far=z+l/2+.37;
    b.face([[a,eave,near],[x,peak,near],[x,peak,far],[a,eave,far]],roof);
    b.face([[x-w/2,eave,z+side*l/2],[x,peak,z+side*l/2],[x+w/2,eave,z+side*l/2]],wall);
  }
}
export function drawLot([type,d,side,n],b){
  const toward=-Math.sign(side),window=0x627e83;
  if(type==='depot'||type==='pit'){
    const pit=type==='pit',h=pit?4.4:6.8,w=pit?10.5:18;
    b.box(0,h/2,0,w,h,n*8,pit?0x9aa9a2:0x7b9194);
    b.box(0,h+.12,0,w+.6,.26,n*8+.85,iron);
    b.box(toward*(w/2+1.25),h-.4,0,2.5,.24,n*8,trim);
    for(let i=0;i<n;i++){
      const z=(i-(n-1)/2)*8,x=toward*(w/2+.05);
      b.box(x,h*.36,z,.18,h*.72,6.2,0x34484b);
      for(let j=1;j<6;j++)b.box(x+toward*.1,h*.10*j,z,.08,.05,5.9,0x718181);
      b.light(x+toward*.1,h*.81,z,.08,.12,3.1,0xffdda6);
      if(pit)b.box(toward*(w/2+2.3),1.92,z-3.5,.18,3.84,.18,0xb5b8a3);
    }
    return;
  }
  if(type==='tanks'){
    for(let i=0;i<n;i++){
      const z=(i-(n-1)/2)*15,r=i===1?6.1:5,h=i===1?11:8.5;
      b.cylinder(0,h/2,z,r,r,h,0xb8c6c0,24);
      b.cylinder(0,h+.77,z,r+.05,.65,1.54,0x819898,24);
      for(let y=1.5;y<h;y+=2.8)b.cylinder(0,y,z,r+.07,r+.07,.12,0x859c98,24);
      for(const dz of [-.42,.42])b.box(toward*(r+.12),h*.51,z+dz,.10,h+.45,.11,iron);
      for(let y=.5;y<h;y+=.55)b.box(toward*(r+.15),y,z,.12,.075,.86,iron);
      b.box(toward*(r-.3),h+.2,z,1.8,.25,2.2,trim);
    }
    b.box(0,1.2,0,1.1,.6,n*15,iron);return;
  }
  if(type==='pipe'){
    for(let i=0;i<n;i++){
      const z=(i-1)*12;
      for(const x of [-2,2])b.box(x,3,z,.45,6,.45,0x65787a);
      b.box(0,6,z,5,.48,.52,trim);
    }
    for(const x of [-1.25,0,1.25])b.beam([x,6.6,-16],[x,6.6,16],.67,0x98978a);
    return;
  }
  if(type==='village'){
    const walls=[0xa6aaa0,cream,0x9a7e6b,0x8eaaa5],roofs=[0x7c655e,0x5a7378,0x75544c];
    for(let i=0;i<n;i++){
      const phase=Math.floor(d/31)+i,x=((i*7)%5)-2,z=(i-(n-1)/2)*10.3,w=6+i%2,eave=4.4+(phase%3)*1.2;
      gable(b,x,z,w,8.3,eave,eave+2.4,walls[phase%4],roofs[phase%3]);
      for(const shift of [-2.3,.1,2.4]){
        b.box(x+toward*(w/2+.07),eave-1.2,z+shift,.13,1.45,1.3,iron);
        if((i+Math.round(shift))%3)b.light(x+toward*(w/2+.14),eave-1.2,z+shift,.045,1.13,1.02,0xd5b687);
      }
      b.box(x,eave+1.4,z+1.5,.60,2,.70,0x715e55);
      b.box(x+toward*(w/2+.74),2.45,z-1.5,1.5,.16,3.3,0x597872);
      b.box(x,1.8,z-4.2,1.55,2.25,.09,window);
    }
    return;
  }
  if(type==='terminal'){
    const len=n*9;
    b.box(0,.55,0,12,1.10,len+3,0x85938b);
    b.box(-1,2.8,0,7.5,3.8,len,window);
    b.box(0,5,0,12,.40,len+4,cream);
    for(let i=0;i<=n;i++){
      const z=-len/2+i*9;
      b.beam([5,1.1,z],[4.2,4.85,z],.26,trim);
      b.light(4.7,4.75,z,1.5,.10,2.3,0xffe3ae);
    }
    b.box(-2,6,-len*.28,5.3,1.6,8.3,0x80979a);
    return;
  }
  if(type==='pier'){
    const width=13,len=83;
    b.box(0,-.20,0,width,.70,len,0x788583);
    for(let i=0;i<n;i++){
      const z=(i-(n-1)/2)*9.8;
      b.cylinder(5.2,-1.18,z,.55,.55,2.8,0x5b605a,10);
      b.box(6.57,-.59,z,.33,1.03,2.2,0x2f3a3a);
      b.cylinder(5.65,.37,z,.25,.33,.47,0x745e4d,12);
      b.box(-4.2,.19,z,.16,.04,4.6,0xddbd7c);
    }
    for(const z of [-21,15])b.box(-8.5,-.08,z,5.4,.48,6.8,0x89908b);
    return;
  }
  // Windswept evergreens and irregular wave-cut rock, distributed in distinct coves.
  const noise=i=>{const k=Math.sin(i*47.23+d*.07)*43758.54;return k-Math.floor(k);};
  for(let i=0;i<n;i++){
    const x=(noise(i+4)-.5)*9,z=(i-(n-1)/2)*6+noise(i)*2;
    if(type==='grove'){
      const h=5.6+noise(i+1)*5.9;
      b.beam([x,-.5,z],[x+.55,h*.72,z+.45],.46,0x5d5448);
      for(let k=0;k<3;k++){
        const r=h*(.25-k*.037);
        b.cylinder(x+k*.21,h*(.44+.17*k),z+k*.16,r,r*.12,h*(.44-k*.055),[0x365651,0x45665a,0x577463][k],7);
      }
    }else{
      const h=2.3+noise(i+21)*4.8,r=2.4+noise(i+1)*3.4;
      const foot=[],crown=[];
      for(let j=0;j<7;j++){
        const a=j*Math.PI*2/7+i,rad=r*(.70+.35*noise(j+i));
        foot.push([x+rad*Math.cos(a),-2.8,z+rad*1.5*Math.sin(a)]);
        crown.push([x+.4+rad*.6*Math.cos(a),h*.51+noise(j+i+12)*1.25-1.45,z+rad*.84*Math.sin(a)]);
      }
      for(let j=0;j<7;j++){
        const k=(j+1)%7,c=j%2?0x72817b:0x586e70;
        b.face([foot[j],foot[k],crown[k]],c);b.face([foot[j],crown[k],crown[j]],c);
        b.face([crown[j],crown[k],[x,h*.68-.75,z]],0x879184);
      }
    }
  }
}
