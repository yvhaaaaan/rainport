# 以太坊多人版与独立核验

## 在同学各自的钱包之间成交

1. 安装 Node.js 后运行 `start.cmd`。网页端口为 8790，RPC 端口为 8558。Windows 的默认账本位于 `%LOCALAPPDATA%\Rainport\evm-assembly`，换安装目录后沿用。已有装配版存档的电脑会继续使用原账本。
2. 用装有 MetaMask 扩展的桌面浏览器打开 `http://127.0.0.1:8790/`，点「连接 MetaMask」。首次配置时，在 MetaMask 核对「弯道档案装配链」后确认。连接页面显示游戏链 ID 和 RPC；手动配置默认使用 `http://127.0.0.1:8558`、链 ID `5394503`、代币符号 `ETH`。两位学生可以使用不同浏览器配置和各自生成的测试钱包。[MetaMask 自定义网络说明](https://support.metamask.io/networks-and-sidechains/managing-networks/verifying-custom-network-information/)
3. 从课堂节点所在电脑运行 `node fund-local.mjs 学生公开钱包地址`。这会从本地的港务车队把该地址的测试 ETH 补至 0.05、CR 补至 500，并输出回执。也可以直接用借用车比赛，裁判支付领奖交易的 Gas。驾驶登录签名会绑定地址、游戏来源、链和合约。
4. 卖方可以按编号或按同款自主报价，买方可以提交最高愿付价挂求购。卖价与买价相交时，市场合约按价格、订单先后撮合。首次支付需要在钱包里授权本次 CR 金额，授权充足时购买整车只需签一笔成交交易。订单到期后，任意钱包均可调用市场合约释放锁定资产或返还托管款。
5. 玩家在 MetaMask 中直接签署装配、挂牌与付款交易。房间裁判负责签署发车和结算。借用车的奖励同样发行给签名登录的地址。

可跨电脑访问的公开演示应使用 HTTPS 反向代理，网页服务监听本机回环地址，设置 `RAINPORT_PUBLIC_ORIGIN` 为代理的公开 HTTPS 来源。学生的以太坊钱包自行连接 Sepolia。节点 URL 中的服务商密钥留在服务器环境中。

## 在游戏之外查一笔交易

本地课堂版用以下命令检查已成交订单，把参数换为钱包页面展示的合约地址和成交回执里的交易哈希。Sepolia 改用独立的 Sepolia RPC 和链 ID 11155111。

```powershell
node verify-sale.mjs http://127.0.0.1:8558 5394503 $archive $transactionHash
```

工具从节点检查区块、合约地址和成交事件，再核对同一笔交易内的 ERC-721 转移与 CR 付款。即使买家后来将某件部件卖出，仍可查证当时交付的编号。每个新发行编号的 `tokenURI` 直接返回包含原创 SVG 图像、发行版、来源赛事、原获得者和名次的 JSON。元数据随合约保存在链上。

## 下载回放并重算比赛

结算页点「核验赛果与回放」，下载核验包。复制可信来源的合约地址，使用自己的节点运行：

```powershell
node verify-evm.mjs race.json http://127.0.0.1:8558 5394503 $archive
```

新合约开赛时写入配置、奖池和规则清单的摘要。清单包括物理版本、车型、赛道及验证程序摘要。工具校验部件型号，按整组真人输入、退赛步数与 AI 规则重演八车比赛，逐项对照轨迹、分段、名次和毫秒用时。完成开奖后，还会核对请求编号、链上的随机数与实际发行的部件。历史合约的回放会显示发车时是否锁定了验证程序。核验能验证提交的输入怎样产生赛果，采集按键和接收时间仍由游戏服务负责。

每场的成绩、回放和当时的验证程序各按 Keccak-256 摘要存入存档下的 `proof-archive/`。设置 `RAINPORT_PROOF_BACKUP` 可同步保留第二份。Windows 启动器默认备份到 `%LOCALAPPDATA%\Rainport\replay-backup`。用于长期展示时，可将该变量设为另一台机器的挂载目录；原文件不可用时，服务会先校验内容摘要再从副本恢复。单场核验包也可以由学生自行留存。历史规则变更后，独立核验应使用与发车摘要对应的源码版本。

## 部署到 Sepolia

`npm run deploy:sepolia -- --prepare` 可离线编译，输出完整 Solidity 标准 JSON、编译器版本和构建摘要，适合在区块浏览器验证源码。默认输出目录是 `.evm-deploy/sepolia/`。

广播前，在部署电脑上设置以下环境变量。专用裁判账户需要 Sepolia 测试 ETH，还要拥有已充测试 LINK 的 VRF v2.5 订阅。学生的收款地址只需要公开地址。请通过本机的秘密管理工具注入裁判私钥。

| 环境变量 | 用途 |
| --- | --- |
| `RAINPORT_RPC_URL` | Sepolia HTTPS JSON-RPC 地址 |
| `RAINPORT_REFEREE_KEY` | 专用测试裁判账户的私钥 |
| `RAINPORT_VRF_SUB_ID` | 同一账户拥有的已充值订阅编号 |
| `RAINPORT_TREASURY` | 接收市场手续费的地址 |
| `RAINPORT_RECIPIENTS` | 逗号分隔的学生公开地址，每人 10,000 CR 和七件初始资产 |

```powershell
npm run deploy:sepolia -- --broadcast
$env:RAINPORT_DEPLOYMENT = "$PWD/.evm-deploy/sepolia/deployment.json"
$env:RAINPORT_ETH_CHAIN_ID = '11155111'
$env:RAINPORT_DATA = "$PWD/.evm-deploy/sepolia/game-data"
npm start
```

脚本验证网络与订阅，部署 Credits、RainportVRF、Archive、PaintShop 和 StickerCases，将适配器登记为订阅消费者，发放初始资产并关闭初始化发行。每一步都记录交易哈希；确认中断后可使用同一输出目录和同一组参数续跑。进程异常结束留下 `deploy.lock` 时，先确认文件中记录的部署进程已结束再移除该锁。只有全部步骤确认后才生成 `deployment.json`。该公开清单可以分享，部署工作目录包含可继续广播的交易日志，应保存在部署电脑上。

正式请求在成绩确认后只发起一次。协调器回调只登记随机结果，随后任意地址可完成领奖，NFT 发行给原车手。关闭网页后仍可恢复等待开奖的比赛。课堂本地链默认使用明确标注的模拟随机源，公开测试网部署使用 Chainlink VRF v2.5。[Sepolia 网络](https://ethereum.org/en/developers/docs/networks/#sepolia) · [VRF 官方参数](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet)

## 车漆账本

本地服务首次升级时会在现有开发链上增加 `PaintShop`，保留原有库存和订单。已有外部部署可以用原 `Archive` 地址作为构造参数部署 `PaintShop`，将其地址写入现用部署清单的同名字段后重启服务。新建 Sepolia 部署自动写入该字段。

每场有效完赛使用已确认的赛事随机数、赛事编号和车手地址抽取一种颜色。合约按赛事和钱包记账，同一结果只解锁一次。可用 `racePaint(赛事编号, 车手地址)` 查询该场漆色，用 `palette(车手地址)` 查询已解锁色，用 `chassisPaint(底盘编号)` 或 `loanerPaint(车手地址)` 查询现用色。色号 0 表示原厂漆，1 至 6 分别对应奖池展示顺序。

## 贴纸宝箱与收藏

新部署使用 `StickerCases(Archive, false)`。裁判在赛事结算后调用 `settleCase`，按「赛事编号＋车手地址」写入未抽中或待开箱。每场有效结算独立以 5% 的概率掉落宝箱。车主签署 `openStickerCase(赛事编号)` 后，20 款等概率揭晓一款，合约更新收藏位图。重复打开返回同一款，退赛无法领箱。两次判定分别以 `RAINPORT_STICKER_CASE_V2` 和 `RAINPORT_STICKER_CONTENTS_V1` 从已确认的赛事随机数派生，持有宝箱时即可自行复算。每箱绑定获奖钱包。

`caseState` 依序以 0–3 表示未结算、未掉箱、待开启、已开启。`casesOf(车手, 起始序号)` 每页最多返回 64 个箱子及其开出款式（0 表示未开启）。`raceSticker` 可核对已开启的结果，`collection` 的第 1–20 位记录已解锁图案。签名调用 `applySticker(底盘编号, 款式)` 装贴；底盘 0 是借用车，款式 0 用于移除。

通过 `RAINPORT_DATA` 指向已有四款贴纸版本的本地账本时，服务会补部署贴纸宝箱合约并迁移收藏。已有 20 款宝箱合约继续按原合约的掉率结算。新的 5% 掉率和含车架的奖池已部署在新版默认的独立测试账本。已有外部网络部署时，由裁判钱包部署 `StickerCases(原 Archive, true)`，在清单中同时保留原 `StickerShop` 并加入 `StickerCases` 地址，用同一裁判钱包启动服务一次。服务读取新合约部署前一个区块为止的旧合约事件，分批复制钱包收藏、借用车和自有车装贴，再永久关闭迁移入口。中断可按同一快照重试。旧款沿用编号 1–4，旧赛事仍可核对原始奖励。

## 已运行的专项验收

- [多人合约与独立奖励](evidence/ethereum-multiplayer-contract.json) · [同场比赛、按车手核验与整车交割](evidence/ethereum-multiplayer-http.json)

- [七项比赛与交易验收](evidence/ethereum-acceptance/checks.json) · [79 笔本地节点原始回执](evidence/ethereum-acceptance/node-receipts.json)
- [个人钱包验收](evidence/ethereum-wallet.json) · [独立成交验单](evidence/ethereum-independent-sale.json)
- [按驾驶输入复算、篡改检测与备份恢复](evidence/ethereum-proof.json)
- [链上元数据与撮合 Gas 对照](evidence/ethereum-market-metadata.json)
- [随机请求、回调和发行](evidence/evm-vrf.json) · [重启后恢复待开奖比赛](evidence/evm-vrf-race.json)
- [公共部署脚本在隔离节点上的全流程演练](evidence/ethereum-deploy-rehearsal.json)

这些本机验收使用独立测试账本。公开 Sepolia 的合约地址和交易链接由实际部署产生。
