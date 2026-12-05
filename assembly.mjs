export const STANDARD_HARDWARE=[1,3,5,7,9,11];
export const ASSEMBLY_SLOTS=['车架','引擎','操控套件','空力套件','素皮外壳','座舱','加速套件'];
export const HARDWARE_MODELS=[
 'H01 潮汐底盘','E1 港湾引擎','E3 高速引擎','T1 公路操控套件','R2 湿地操控套件','W1 低阻空力套件','W3 高下压力空力套件',
 'B1 铝板素壳','B2 复材素壳','C1 双座座舱','C2 轻量竞赛座舱','A1 出弯加速套件','A2 长直道加速套件',
];
export const hardwareSlot=model=>Math.ceil(model/2);
export const HARDWARE_CONTENTS=[
 '承载结构和安装基准','引擎与进气','悬挂、转向、刹车和四轮','前唇与尾翼','无涂装外皮','座椅、仪表、安全带与座舱内饰',
 '变速箱、传动总成、供油、供电、冷却、排气和电控',
];
export const ADDITIONAL_DROPS=[7,8,9,10,11,12];
export const raceHardware=full=>STANDARD_HARDWARE.slice(0,full?6:3);
