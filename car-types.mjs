export const CAR_TYPES=Object.freeze(['gt','rally','classic','prototype']);

export function isCarType(value){
  return CAR_TYPES.includes(value);
}

export function normalizeCarType(value){
  return isCarType(value)?value:'gt';
}
