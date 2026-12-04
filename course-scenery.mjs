// Metres along the existing racing line; positive lateral distances face the sea.
export const COURSE_LANDMARKS=[
  {id:'customs',d:145,x:26},
  {id:'drydock',d:780,x:-34},
  {id:'market',d:1445,x:27},
  {id:'bridge',d:2070,x:0},
  {id:'ferry',d:2720,x:43},
  {id:'lighthouse',d:3520,x:28}
];

export function districtAt(d){
  if(d<510)return 'terminal';
  if(d<1130)return 'shipyard';
  if(d<1820)return 'market';
  if(d<2310)return 'bridge';
  if(d<3080)return 'ferry';
  return 'headland';
}
