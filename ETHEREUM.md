# 以太坊演示与独立核验

## 在 GitHub Codespaces 中试玩

1. 登录 GitHub，点击[启动《弯道档案》的 Codespace](https://codespaces.new/yvhaaaaan/rainport?quickstart=1)。首次启动会安装依赖、部署独立的以太坊开发链和发放测试库存。
2. 在编辑器底部选「端口」（Ports），从 `8790 · 弯道档案` 的转发地址打开游戏。页面打开前可用终端运行 `tail -f .evm-classroom/server.log` 查看启动进度。
3. 在「钱包」切换 A、B、C 即可验证双方成交。云端演示使用该实例内的测试钱包和链。两个人各自创建的 Codespace 具有独立存档，可在同一场课堂演示中通过屏幕共享展示完整流程。
4. 保持 8790 端口为 **Private**。试玩结束后，在 [Codespaces 列表](https://github.com/codespaces) 停止实例，后续恢复同一 Codespace 可继续使用其存档。

## 在同学各自的钱包之间成交

1. Windows 源码版安装依赖后运行 `start-ethereum.cmd`。网页端口为 8790，RPC 端口为 8547。新合约存档位于 `.evm-classroom/`。已有 8787 开发链继续使用 `data/`。
2. 在浏览器钱包里选择本机网络 `http://127.0.0.1:8547`、链 ID `31337`。游戏「钱包 → 连接个人钱包」会核对账本，再按当前地址读取库存。两名学生宜使用不同浏览器配置和各自生成的测试钱包。
3. 从课堂节点所在电脑运行 `node fund-local.mjs 学生公开钱包地址`。这会从本地的港务车队把该地址的测试 ETH 补至 0.05、CR 补至 500，并输出回执。也可以直接用借用车比赛，裁判支付领奖交易的 Gas。驾驶登录签名会绑定地址、游戏来源、链和合约。
4. 卖方可以在市场按编号挂牌获得的部件。买方签名之前能核对编号和金额。首次支付需要在钱包里授权本次 CR 金额，授权充足时购买整车只需签一笔成交交易。钱包页面可撤销剩余额度。拒绝钱包弹窗后可重新核对订单。
5. 沿用演示钱包 A、B、C 时，由本机节点代签。连接个人钱包时，由浏览器钱包直接向资产合约提交交易。Sepolia 部署将学生接收地址分别配置在部署参数里，可在车库用本人钱包装好初始赛车，再以 500 CR 成交。

可跨电脑访问的公开演示应使用 HTTPS 反向代理，网页服务监听本机回环地址，设置 `RAINPORT_PUBLIC_ORIGIN` 为代理的公开 HTTPS 来源。学生的以太坊钱包自行连接 Sepolia。节点 URL 中的服务商密钥留在服务器环境中。

## 在游戏之外查一笔交易

本地课堂版用以下命令检查已成交订单，把参数换为钱包页面展示的合约地址和成交回执里的交易哈希。Sepolia 改用独立的 Sepolia RPC 和链 ID 11155111。

```powershell
node verify-sale.mjs http://127.0.0.1:8547 31337 $archive $transactionHash
```

工具从节点检查区块、合约地址和成交事件，再核对同一笔交易内的 ERC-721 转移与 CR 付款。即使买家后来将某件部件卖出，仍可查证当时交付的编号。每个新发行编号的 `tokenURI` 直接返回包含原创 SVG 图像、发行版、来源赛事、原获得者和名次的 JSON。元数据随合约保存在链上。

## 下载回放并重算比赛

结算页点「核验赛果与回放」，下载核验包。复制可信来源的合约地址，使用自己的节点运行：

```powershell
node verify-evm.mjs race.json http://127.0.0.1:8547 31337 $archive
```

新合约开赛时写入配置、奖池和规则清单的摘要。清单包括物理版本、车型、赛道及验证程序摘要。工具校验部件型号，从驾驶输入重新模拟玩家和七名 AI，逐项对照轨迹、分段、名次和毫秒用时。完成开奖后，还会核对请求编号、链上的随机数与实际发行的部件。历史合约的回放会显示发车时是否锁定了验证程序。核验能验证提交的输入怎样产生赛果，采集按键和接收时间仍由游戏服务负责。

每场的成绩、回放和当时的验证程序各按 Keccak-256 摘要存入存档下的 `proof-archive/`。设置 `RAINPORT_PROOF_BACKUP` 可同步保留第二份。Windows 课堂启动器默认备份到 `%LOCALAPPDATA%\Rainport\replay-backup`。用于长期展示时，可将该变量设为另一台机器的挂载目录；原文件不可用时，服务会先校验内容摘要再从副本恢复。单场核验包也可以由学生自行留存。历史规则变更后，独立核验应使用与发车摘要对应的源码版本。

## 部署到 Sepolia

`npm run deploy:sepolia -- --prepare` 可离线编译，输出完整 Solidity 标准 JSON、编译器版本和构建摘要，适合在区块浏览器验证源码。默认输出目录是 `.evm-deploy/sepolia/`。

广播前，在部署电脑上设置以下环境变量。专用裁判账户需要 Sepolia 测试 ETH，还要拥有已充测试 LINK 的 VRF v2.5 订阅。学生的收款地址只需要公开地址。请通过本机的秘密管理工具注入裁判私钥。

| 环境变量 | 用途 |
| --- | --- |
| `RAINPORT_RPC_URL` | Sepolia HTTPS JSON-RPC 地址 |
| `RAINPORT_REFEREE_KEY` | 专用测试裁判账户的私钥 |
| `RAINPORT_VRF_SUB_ID` | 同一账户拥有的已充值订阅编号 |
| `RAINPORT_TREASURY` | 接收市场手续费的地址 |
| `RAINPORT_RECIPIENTS` | 逗号分隔的学生公开地址，每人 10,000 CR 和四件初始资产 |

```powershell
npm run deploy:sepolia -- --broadcast
$env:RAINPORT_DEPLOYMENT = "$PWD/.evm-deploy/sepolia/deployment.json"
$env:RAINPORT_ETH_CHAIN_ID = '11155111'
$env:RAINPORT_DATA = "$PWD/.evm-deploy/sepolia/game-data"
npm start
```

脚本验证网络与订阅，部署 Credits、RainportVRF、Archive，将适配器登记为订阅消费者，发放初始资产并关闭初始化发行。每一步都记录交易哈希；确认中断后可使用同一输出目录和同一组参数续跑。进程异常结束留下 `deploy.lock` 时，先确认文件中记录的部署进程已结束再移除该锁。只有全部步骤确认后才生成 `deployment.json`。该公开清单可以分享，部署工作目录包含可继续广播的交易日志，应保存在部署电脑上。

正式请求在成绩确认后只发起一次。协调器回调只登记随机结果，随后任意地址可完成领奖，NFT 发行给原车手。关闭网页后仍可恢复等待开奖的比赛。课堂本地链默认使用明确标注的模拟随机源，公开测试网部署使用 Chainlink VRF v2.5。[Sepolia 网络](https://ethereum.org/en/developers/docs/networks/#sepolia) · [VRF 官方参数](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet)

## 已运行的专项验收

- [七项比赛与交易验收](evidence/ethereum-acceptance/checks.json) · [77 笔本地节点原始回执](evidence/ethereum-acceptance/node-receipts.json)
- [个人钱包验收](evidence/ethereum-wallet.json) · [独立成交验单](evidence/ethereum-independent-sale.json)
- [按驾驶输入复算、篡改检测与备份恢复](evidence/ethereum-proof.json)
- [链上元数据与撮合 Gas 对照](evidence/ethereum-market-metadata.json)
- [随机请求、回调和发行](evidence/evm-vrf.json) · [重启后恢复待开奖比赛](evidence/evm-vrf-race.json)
- [公共部署脚本在隔离节点上的全流程演练](evidence/ethereum-deploy-rehearsal.json)

这些本机验收使用独立测试账本。公开 Sepolia 的合约地址和交易链接由实际部署产生。
