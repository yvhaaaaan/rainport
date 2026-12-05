import {launch} from './server.mjs';
const h=await launch({listen:false,seedMarket:process.argv.includes('--demo-market')});
try{console.log(JSON.stringify({chainId:h.network.chainId,contracts:h.meta,wallets:h.wallets,courseIds:h.courseIds},null,2))}finally{await h.stop()}
