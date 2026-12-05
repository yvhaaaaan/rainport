import {normalizeCarType} from './car-types.mjs';

const designs={
  gt:{material:'铝合金',structure:'空间车架',detail:'低位铝合金纵梁围住双座舱，车尾三角桁架托住中后置引擎。金色机加工接头连接悬挂与副车架。'},
  rally:{material:'铬钼钢',structure:'防滚笼车架',detail:'高位钢管防滚笼、交叉门杆和双斜撑围住座舱，前置引擎下方加装带加强筋的护板。'},
  classic:{material:'高强度钢',structure:'梯形大梁车架',detail:'两根深截面钢梁通过横梁连接。中央传动通道把前置引擎与后桥连在一起，座舱两边保留冲压地板。'},
  prototype:{material:'碳纤维',structure:'单体壳车架',detail:'编织碳纤维形成狭窄的开放式座舱和封闭侧箱，金属嵌件连接前悬挂和可拆的后动力副架。'},
};

export const frameDesign=type=>designs[normalizeCarType(type)];
export function frameName(type){
  const {material,structure}=frameDesign(type);
  return material+structure;
}
