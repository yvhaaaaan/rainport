// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;
import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

/// Ordered active orders for one specification and one side of the market.
library LiveOrders {
    struct Links {uint previous; uint next;}
    struct Level {uint first; uint last;}
    struct Book {
        uint head;
        mapping(uint => Links) links;
        mapping(uint => Level) levels;
        mapping(uint => uint) priceWords;
    }

    // Prices fit in 30 bits. Each of the four levels summarizes 256 children.
    function markPrice(Book storage book, uint price, bool present) private {
        for (uint depth; depth < 4; ++depth) {
            uint mask = uint(1) << (price & 255);
            price >>= 8;
            uint key = (depth << 32) | price;
            uint oldWord = book.priceWords[key];
            uint newWord = present ? oldWord | mask : oldWord & ~mask;
            book.priceWords[key] = newWord;
            if ((oldWord == 0) == (newWord == 0)) break;
        }
    }

    // Find the nearest strictly better price. Lower priority numbers come first.
    function previousPrice(Book storage book, uint price) private view returns (uint) {
        for (uint depth; depth < 4; ++depth) {
            uint below = (uint(1) << (price & 255)) - 1;
            price >>= 8;
            uint candidates = book.priceWords[(depth << 32) | price] & below;
            if (candidates == 0) continue;
            uint prefix = (price << 8) | Math.log2(candidates);
            while (depth > 0) {
                --depth;
                prefix = (prefix << 8) | Math.log2(book.priceWords[(depth << 32) | prefix]);
            }
            return prefix;
        }
        return 0;
    }

    function insert(Book storage book, uint id, uint priority) internal {
        Level storage level = book.levels[priority];
        uint previous = level.last;
        if (previous == 0) {
            previous = book.levels[previousPrice(book, priority)].last;
            markPrice(book, priority, true);
            level.first = id;
        }
        level.last = id;
        uint next = previous == 0 ? book.head : book.links[previous].next;
        book.links[id] = Links(previous, next);
        if (previous == 0) book.head = id;
        else book.links[previous].next = id;
        if (next != 0) book.links[next].previous = id;
    }

    function remove(Book storage book, uint id, uint priority) internal {
        Links memory links = book.links[id];
        // An incoming order that immediately crosses has never rested in this book.
        if (links.previous == 0 && book.head != id) return;
        Level storage level = book.levels[priority];
        if (level.first == id && level.last == id) {
            delete book.levels[priority];
            markPrice(book, priority, false);
        } else if (level.first == id) level.first = links.next;
        else if (level.last == id) level.last = links.previous;
        if (links.previous == 0) book.head = links.next;
        else book.links[links.previous].next = links.next;
        if (links.next != 0) book.links[links.next].previous = links.previous;
        delete book.links[id];
    }
}

/// Wallets can render the art and provenance directly from eth_call without a game server.
contract ArchiveLabels {
    using Strings for uint;
    function render(uint id, uint model, uint edition, bytes32 raceId, address first, uint rank)
        external pure returns (string memory)
    {
        string[13] memory models = [unicode"H01 潮汐底盘",unicode"E1 港湾引擎",unicode"E3 高速引擎",
            unicode"T1 公路操控套件",unicode"R2 湿地操控套件",unicode"W1 低阻空力套件",unicode"W3 高下压力空力套件",
            unicode"B1 铝板素壳",unicode"B2 复材素壳",unicode"C1 双座座舱",unicode"C2 轻量竞赛座舱",unicode"A1 出弯加速套件",unicode"A2 长直道加速套件"];
        string[4] memory editions = [unicode"普通",unicode"精良",unicode"稀有",unicode"传奇"];
        string[4] memory colors = ["#abc4be","#68d7c0","#aeadff","#ffab66"];
        string memory name = string.concat(models[model], " #", id < 10 ? "00" : id < 100 ? "0" : "", id.toString());
        string memory source = rank == 0 ? unicode"初始发行" : Strings.toHexString(uint(raceId), 32);
        string memory art;
        if (model == 0) {
            art = '<path d="M18 62l13-22 45-7 18 13 23 8-3 12H18zM34 40l-7 15h69L75 37z"/><circle cx="39" cy="67" r="9"/><circle cx="95" cy="67" r="9"/>';
        } else if (model <= 2) {
            art = '<path d="M29 41h57l13 10v21H34l-9-10zM40 40l5-11h30l6 11M38 53h43m-40 8h40M20 45v20m82-19v19"/>';
        } else if (model <= 4) {
            art = '<circle cx="64" cy="55" r="27"/><circle cx="64" cy="55" r="14"/><path d="M46 36l6 6m13-14v9m17-2l-6 7m15 13h-9m1 18l-7-7m-12 16v-9m-19 1l7-8m-14-11h9"/>';
        } else if (model<=6) {
            art = '<path d="M17 40l92-6 4 10-93 10zM18 34v22m94-28v20M38 53l5 20h9l-3-21m28-3l6 22h8l-4-23"/>';
        } else if (model<=8) {
            art='<path d="M12 66l12-15 22-7 16-14h26l14 14 14 5 2 17H12zm35-22h53M27 66a9 9 0 1 1 18 0m42 0a9 9 0 1 1 18 0"/>';
        } else if (model<=10) {
            art='<path d="M34 70V42l8-11h13l8 11v28zm35 0V42l8-11h13l8 11v28zM39 47l19 16m19-16 16 16"/>';
        } else {
            art='<path d="M20 40h26v24H20zm32 6h25v13H52zm31-11h22v35H83zM45 51h8m24 0h6m22-8h9m-9 17h9M27 66v8h65v-4"/>';
        }
        bytes memory svg = abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 100"><rect width="128" height="100" rx="6" fill="#142027"/>',
            '<g fill="none" stroke="', colors[edition], '" stroke-width="3" stroke-linejoin="round">', art,
            '</g><g fill="#eee9d9" font-family="sans-serif"><text x="8" y="15" font-size="8">RAINPORT ARCHIVE</text>',
            '<text x="8" y="93" font-size="7">', name, '</text></g></svg>'
        );
        bytes memory metadata = abi.encodePacked('{"name":"', name,
            unicode'","description":"弯道档案 · 雨港车辆与部件收藏。","image":"data:image/svg+xml;base64,',
            Base64.encode(svg), unicode'","attributes":[{"trait_type":"型号","value":"', models[model],
            unicode'"},{"trait_type":"发行版","value":"', editions[edition],
            unicode'"},{"trait_type":"来源","value":"', source,
            unicode'"},{"trait_type":"获得者","value":"', Strings.toHexString(first), '"}',
            rank == 0 ? "" : string.concat(unicode',{"trait_type":"获得名次","value":', rank.toString(), '}'), ']}');
        return string.concat("data:application/json;base64,", Base64.encode(metadata));
    }
}

contract Credits is ERC20 {
    constructor(address[] memory drivers) ERC20("Rainport Credits","CR") {
        for(uint i=0;i<drivers.length;i++) _mint(drivers[i],10000);
    }
    function decimals() public pure override returns(uint8){return 0;}
}
interface IRandom {
    function request(bytes32 race,address driver) external returns(uint256 requestId);
    function read(uint256 requestId) external view returns(bool ready,uint256 value);
}
contract LocalMockRandom is IRandom {
    uint256 private count;
    mapping(uint256=>uint256) private words;
    constructor(){require(block.chainid==0x525047||block.chainid==0x525054||block.chainid==31337||block.chainid==1337,"DevelopmentChainOnly");}
    function word(bytes32 r,address d) public view returns(uint){
        return uint(keccak256(abi.encode("LOCAL_MOCK_V1",block.chainid,r,d)));
    }
    function request(bytes32 r,address d) external returns(uint256 id){
        id=++count;words[id]=word(r,d);
    }
    function read(uint256 id) external view returns(bool,uint256){
        return (id!=0&&id<=count,words[id]);
    }
}
contract Archive is ERC721, ReentrancyGuard {
    using LiveOrders for LiveOrders.Book;
    ArchiveLabels private immutable labels = new ArchiveLabels();
    Credits public immutable credits;
    address public immutable referee;
    address public immutable treasury;
    IRandom public source;
    uint public tokenCount; uint public orderCount; bool public genesisClosed;
    struct Asset {uint8 model;uint8 edition;uint mount;uint lockId;uint[6] parts;bytes32 origin;address first;uint8 originRank;}
    mapping(uint=>Asset) private items;
    enum Kind {None,Model,Serial,Car,Bid}
    enum Status {None,Open,Sold,Cancelled,Expired}
    struct Order {Kind kind;Status status;address maker;address buyer;uint key;uint price;uint paid;uint expiry;uint soldAt;uint linked;uint[7] ids;}
    mapping(uint=>Order) private orders;
    mapping(Kind => mapping(uint => LiveOrders.Book)) private books;
    uint private constant MAX_PRICE = 1e9;
    struct Race {uint8 stage;uint8 rank;uint16 odds;uint16 pool;uint totalMs;uint prize;uint startTime;uint[7] config;bytes32 configHash;bytes32 summary;bytes32 replay;IRandom rng;}
    mapping(bytes32=>Race) private races;
    mapping(bytes32=>uint256) private rewardRequests;
    mapping(uint=>uint) public busyUntil;
    mapping(uint=>bytes32) private active;
    event Opened(uint indexed id,address indexed maker,Kind kind,uint price,uint[7] ids);
    event Filled(uint indexed id,address indexed seller,address indexed buyer,uint price,uint fee,uint[7] ids);
    event Closed(uint indexed id,Status status);
    event Fitted(uint indexed car,uint indexed part,uint slot,uint old);
    event Grid(bytes32 indexed race,address indexed driver,uint[7] config,bytes32 configHash,uint oddsVersion,uint poolVersion);
    event Classified(bytes32 indexed race,address indexed driver,uint rank,uint totalMs,bytes32 summary,bytes32 replay);
    event RewardRequested(bytes32 indexed race,address indexed driver,address source,uint256 requestId);
    event Reward(bytes32 indexed race,address indexed driver,uint tier,uint token);
    constructor(Credits token,address fees,IRandom rng) ERC721("Curve Archive","ARC") {
        credits=token;referee=msg.sender;treasury=fees;source=rng;
    }
    modifier official(){require(msg.sender==referee,"RefereeOnly");_;}
    function setRandomSource(IRandom rng) external official {
        require(block.chainid==0x525047||block.chainid==0x525054||block.chainid==31337||block.chainid==1337,"SourceFixed");
        require(address(rng).code.length!=0);source=rng;
    }
    function asset(uint t) external view returns(Asset memory){ownerOf(t);return items[t];}
    function tokenURI(uint t) public view override returns(string memory){
        _requireOwned(t);
        Asset storage a=items[t];
        return labels.render(t,a.model,a.edition,a.origin,a.first,a.originRank);
    }
    function order(uint o) external view returns(Order memory){return orders[o];}
    function entry(bytes32 r,address d) public pure returns(bytes32){return keccak256(abi.encode(r,d));}
    function race(bytes32 r,address d) external view returns(Race memory){return races[entry(r,d)];}
    function _issue(address who,uint8 m,uint8 e,bytes32 r,uint8 rank) internal returns(uint t){
        t=++tokenCount;Asset storage a=items[t];a.model=m;a.edition=e;a.origin=r;a.first=who;a.originRank=rank;_mint(who,t);
    }
    function seed(address who,uint8 m,uint8 e) external official returns(uint){require(!genesisClosed&&m<=12&&e<4);return _issue(who,m,e,0,0);}
    function seal() external official {genesisClosed=true;}
    function _free(uint t) internal view {
        Asset storage a=items[t];
        require(a.lockId==0,"AssetListed");require(a.mount==0,"PartMounted");require(busyUntil[t]<=block.timestamp,"CarRacing");
        for(uint i=0;i<6;i++)require(a.parts[i]==0,"CarAssembled");
    }
    function _update(address to,uint t,address auth) internal override returns(address){
        if(_ownerOf(t)!=address(0)) _free(t);
        return super._update(to,t,auth);
    }
    function fit(uint c,uint s,uint t) external {
        Asset storage car=items[c];require(ownerOf(c)==msg.sender&&car.model==0&&s<6,"NotYourChassis");
        require(car.lockId==0,"CarListed");require(busyUntil[c]<=block.timestamp,"CarRacing");
        if(t!=0){require(ownerOf(t)==msg.sender&&items[t].model>0&&(items[t].model-1)/2==s,"IncompatiblePart");_free(t);}
        uint old=car.parts[s];if(old!=0)items[old].mount=0;car.parts[s]=t;if(t!=0)items[t].mount=c;
        emit Fitted(c,t,s,old);
    }
    function _key(uint t) internal view returns(uint){return uint(items[t].model)*4+items[t].edition;}
    function _new(Kind k,uint key,uint price,uint expiry) internal returns(uint id){
        require(price>0&&price<=MAX_PRICE,"InvalidPrice");
        require(expiry>block.timestamp&&expiry<=block.timestamp+30 days,"InvalidExpiry");
        id=++orderCount;Order storage o=orders[id];o.kind=k;o.key=key;o.status=Status.Open;o.maker=msg.sender;o.price=price;o.expiry=expiry;
    }
    function _priority(Order storage o) private view returns(uint){
        return o.kind==Kind.Bid ? MAX_PRICE+1-o.price : o.price;
    }
    function _removeResting(uint id) private {
        Order storage o=orders[id];
        if(o.kind==Kind.Model||o.kind==Kind.Bid) books[o.kind][o.key].remove(id,_priority(o));
    }
    function best(Kind k,uint key,uint limit,address actor) public view returns(uint){
        LiveOrders.Book storage book=books[k][key];
        for(uint id=book.head;id!=0;id=book.links[id].next){
            Order storage o=orders[id];
            if(k==Kind.Model ? o.price>limit : o.price<limit) break;
            if(o.expiry>block.timestamp&&o.maker!=actor)return id;
        }
        return 0;
    }
    function list(Kind k,uint t,uint price,uint expiry) external nonReentrant returns(uint id){
        require(ownerOf(t)==msg.sender,"NotOwner");Asset storage a=items[t];
        if(k==Kind.Car){require(a.model==0&&a.lockId==0&&busyUntil[t]<=block.timestamp,"CarUnavailable");}
        else {require(k==Kind.Model||k==Kind.Serial,"PartOnly");_free(t);}
        id=_new(k,_key(t),price,expiry);Order storage o=orders[id];o.ids[0]=t;a.lockId=id;
        if(k==Kind.Car)for(uint i=0;i<6;i++){
            uint p=a.parts[i];require(p!=0&&ownerOf(p)==msg.sender&&items[p].lockId==0&&items[p].mount==t,"IncompleteCar");
            items[p].lockId=id;o.ids[i+1]=p;
        }
        emit Opened(id,msg.sender,k,price,o.ids);
        if(k==Kind.Model){
            uint bidId=best(Kind.Bid,o.key,price,msg.sender);
            if(bidId!=0)_match(id,bidId,orders[bidId].price);
            else books[k][o.key].insert(id,_priority(o));
        }
    }
    function bid(uint key,uint price,uint expiry) external nonReentrant returns(uint id){
        require(key<52,"UnknownSpec");id=_new(Kind.Bid,key,price,expiry);
        require(credits.transferFrom(msg.sender,address(this),price));
        emit Opened(id,msg.sender,Kind.Bid,price,orders[id].ids);
        uint ask=best(Kind.Model,key,price,msg.sender);
        if(ask!=0)_match(ask,id,orders[ask].price);
        else books[Kind.Bid][key].insert(id,_priority(orders[id]));
    }
    function _match(uint ask,uint bidId,uint price) internal {
        _removeResting(bidId);
        Order storage b=orders[bidId];b.status=Status.Sold;b.ids[0]=orders[ask].ids[0];b.buyer=b.maker;b.paid=price;b.soldAt=block.timestamp;
        b.linked=ask;orders[ask].linked=bidId;
        _deliver(ask,b.maker,true,price);
        if(b.price>price)require(credits.transfer(b.maker,b.price-price));
    }
    function _pay(address buyer,address to,bool escrow,uint amount) internal {
        if(amount==0)return;
        require(escrow?credits.transfer(to,amount):credits.transferFrom(buyer,to,amount),"PaymentFailed");
    }
    function _deliver(uint id,address buyer,bool escrow,uint price) internal{
        Order storage o=orders[id];require(o.status==Status.Open&&o.expiry>block.timestamp,"OrderClosed");
        require(o.kind!=Kind.Bid&&buyer!=o.maker,"WrongBuyer");
        _removeResting(id);
        o.status=Status.Sold;o.buyer=buyer;o.paid=price;o.soldAt=block.timestamp;
        uint fee=price*2/100;_pay(buyer,o.maker,escrow,price-fee);_pay(buyer,treasury,escrow,fee);
        for(uint i=0;i<(o.kind==Kind.Car?7:1);i++){
            uint t=o.ids[i];require(items[t].lockId==id&&ownerOf(t)==o.maker,"DeliveryChanged");
            items[t].lockId=0;
            // Only this atomic bundle path may move mounted NFTs. No receiver callbacks intervene.
            super._update(buyer,t,address(0));
        }
        emit Filled(id,o.maker,buyer,price,fee,o.ids);
    }
    function buy(uint id,uint expectedPrice) external nonReentrant{
        Order storage o=orders[id];require(o.price==expectedPrice,"PriceChanged");
        if(o.kind==Kind.Model)require(best(Kind.Model,o.key,o.price,msg.sender)==id,"BetterAskExists");
        _deliver(id,msg.sender,false,o.price);
    }
    function close(uint id) external nonReentrant{
        Order storage o=orders[id];require(o.status==Status.Open,"OrderClosed");
        bool expired=o.expiry<=block.timestamp;require(expired||o.maker==msg.sender,"NotYourOrder");
        _removeResting(id);
        o.status=expired?Status.Expired:Status.Cancelled;
        if(o.kind==Kind.Bid)require(credits.transfer(o.maker,o.price));
        else for(uint i=0;i<(o.kind==Kind.Car?7:1);i++)items[o.ids[i]].lockId=0;
        emit Closed(id,o.status);
    }
    function coursePoolCount() external pure returns(uint16){return 15;}
    mapping(bytes32=>bytes32) public raceRules;
    mapping(bytes32=>bytes32) public multiplayerManifest;
    mapping(bytes32=>bool) private hasSoloGrid;
    mapping(bytes32=>uint256) private classifiedRanks;
    address public rewardCases;
    mapping(bytes32=>bool) public boxedFinish;
    mapping(uint=>bool) public harborPrototype;
    mapping(uint=>address) public caseOriginDriver;
    uint8 public constant PAINT_CASE_MODEL=13;
    mapping(bytes32=>bool) public paintCasePrize;
    uint8 public constant STICKER_CASE_MODEL=14;
    mapping(bytes32=>bool) public stickerCasePrize;
    function bindRewardCases(address issuer) external official {
        require(rewardCases==address(0)&&issuer.code.length!=0);
        require(address(RewardCases(issuer).archive())==address(this));
        rewardCases=issuer;
    }
    function issuePrototype(address owner,bytes32 raceId,address driver) external returns(uint[7] memory ids) {
        require(msg.sender==rewardCases);
        uint8 rank=races[entry(raceId,driver)].rank;
        ids[0]=_issue(owner,0,0,raceId,rank);
        caseOriginDriver[ids[0]]=driver;
        harborPrototype[ids[0]]=true;
        for(uint i=0;i<6;i++){
            uint part=_issue(owner,uint8(1+2*i),0,raceId,rank);
            caseOriginDriver[part]=driver;
            ids[i+1]=part;items[part].mount=ids[0];items[ids[0]].parts[i]=part;
            emit Fitted(ids[0],part,i,0);
        }
    }
    event RulesLocked(bytes32 indexed race,address indexed driver,bytes32 manifestHash);
    event MultiplayerGrid(bytes32 indexed race,bytes32 indexed manifestHash,uint256 driverCount);
    function multiplayerCapacity() external pure returns(uint8){return 8;}
    function startVerified(bytes32 r,address d,uint car,uint16 pool,bytes32 manifestHash) external official{
        require(manifestHash!=bytes32(0)&&pool>=1&&pool<=15,"InvalidManifest");
        _reserveSolo(r);
        _startVerified(r,d,car,pool,manifestHash);
    }
    function startMultiplayer(
        bytes32 r,address[] calldata drivers,uint256[7][] calldata configurations,uint16 pool,bytes32 manifestHash
    ) external official{
        require(r!=0&&manifestHash!=0&&pool>=1&&pool<=15,"InvalidManifest");
        require(drivers.length!=0&&drivers.length<=8&&drivers.length==configurations.length,"InvalidGrid");
        require(multiplayerManifest[r]==0&&!hasSoloGrid[r],"RaceAlreadyReserved");
        multiplayerManifest[r]=manifestHash;
        for(uint256 i;i<drivers.length;++i){
            uint256[7] calldata configuration=configurations[i];
            address driver=drivers[i];
            _startVerified(r,driver,configuration[0],pool,manifestHash);
            require(races[entry(r,driver)].configHash==keccak256(abi.encode(configuration,uint16(1),pool)),"GridChanged");
        }
        emit MultiplayerGrid(r,manifestHash,drivers.length);
    }
    function _reserveSolo(bytes32 r) private{
        require(multiplayerManifest[r]==0,"RaceAlreadyReserved");
        hasSoloGrid[r]=true;
    }
    function _startVerified(bytes32 r,address d,uint car,uint16 pool,bytes32 manifestHash) private{
        _start(r,d,car,pool);
        raceRules[entry(r,d)]=manifestHash;
        emit RulesLocked(r,d,manifestHash);
    }
    function start(bytes32 r,address d,uint car) external official{_reserveSolo(r);_start(r,d,car,1);}
    function startCourse(bytes32 r,address d,uint car,uint16 pool) external official{
        require(pool>=1&&pool<=15,"InvalidCourse");_reserveSolo(r);_start(r,d,car,pool);
    }
    function _start(bytes32 r,address d,uint car,uint16 pool) internal{
        bytes32 k=entry(r,d);Race storage g=races[k];require(g.stage==0&&d!=address(0),"AlreadyStarted");
        g.stage=1;g.startTime=block.timestamp;g.odds=1;g.pool=pool;g.rng=source;
        require(pool<10||rewardCases!=address(0),"MissingRewardCases");
        if(rewardCases!=address(0))boxedFinish[k]=true;
        if(car!=0){
            require(ownerOf(car)==d&&items[car].model==0&&items[car].lockId==0&&busyUntil[car]<=block.timestamp,"CarUnavailable");
            g.config[0]=car;
            for(uint i=0;i<6;i++){uint p=items[car].parts[i];require(p!=0&&items[p].lockId==0,"IncompleteCar");g.config[i+1]=p;}
            busyUntil[car]=block.timestamp+300;active[car]=k;
        }
        g.configHash=keccak256(abi.encode(g.config,g.odds,g.pool));emit Grid(r,d,g.config,g.configHash,g.odds,pool);
    }
    function abandon(bytes32 r,address d) external official {
        bytes32 k=entry(r,d);Race storage g=races[k];require(g.stage==1);g.stage=4;
        if(active[g.config[0]]==k)busyUntil[g.config[0]]=0;
    }
    function confirm(bytes32 r,address d,uint8 rank,uint ms,bytes32 summary,bytes32 replay) external official{
        bytes32 k=entry(r,d);Race storage g=races[k];
        require(g.stage==1&&rank>=1&&rank<=8&&ms>0&&ms<=240000,"InvalidResult");
        bool multiplayer=multiplayerManifest[r]!=0;
        require((multiplayer||block.timestamp<=g.startTime+300)&&block.timestamp+2>=g.startTime+ms/1000,"InvalidClock");
        if(multiplayer){
            uint256 position=uint256(1)<<(rank-1);
            require((classifiedRanks[r]&position)==0,"RankAlreadyClassified");
            classifiedRanks[r]|=position;
        }
        g.stage=2;g.rank=rank;g.totalMs=ms;g.summary=summary;g.replay=replay;
        if(active[g.config[0]]==k)busyUntil[g.config[0]]=0;
        emit Classified(r,d,rank,ms,summary,replay);
    }
    function tier(uint rank,uint roll) public pure returns(uint8){
        require(rank>0&&rank<=8&&roll<10000);
        if(rank==1)return roll<2000?1:roll<7000?2:roll<9850?3:4;
        if(rank<=3)return roll<1000?0:roll<5500?1:roll<8900?2:roll<9950?3:4;
        if(rank<=5)return roll<3000?0:roll<8500?1:roll<9700?2:roll<9990?3:4;
        return roll<5500?0:roll<9500?1:roll<9900?2:roll<9998?3:4;
    }
    function rewardModel(uint16 pool,uint8 edition,uint pick) public pure returns(uint8){
        require(edition<4,"InvalidEdition");
        if(pool>=10&&pool<=15){
            bool includesSticker=pool>=13;
            if(includesSticker)pool-=3;
            if(edition==0){
                uint hardware=pool==10?11:9;
                pick%=hardware+(includesSticker?2:1);
                if(pick==hardware)return PAINT_CASE_MODEL;
                if(pick>hardware)return STICKER_CASE_MODEL;
            }
            pool-=3;
        }
        if(pool>=7&&pool<=9){
            pool-=3;
            uint legacyChoices=pool==4?(edition==0?5:4):3;
            pick%=legacyChoices+6;
            if(pick>=legacyChoices)return uint8(7+pick-legacyChoices);
        }
        if(pool>=4 && pool<=6){
            uint choices=pool==4?(edition==0?5:4):3;
            pick=pick%choices;
            if(pick==choices-1)return 0; // A newly minted bare chassis, all six slots empty.
            pool-=3;
        }
        if(pool==2)return pick%2==0?(edition==0?1:2):3;
        if(pool==3)return pick%2==0?4:(edition==0?5:6);
        require(pool==1,"InvalidCourse");
        uint8[4] memory common=[uint8(1),3,5,4];uint8[3] memory other=[uint8(4),2,6];
        return edition==0?common[pick%4]:other[pick%3];
    }
    function rewardRandomness(bytes32 r,address d) external view returns(address sourceAddress,uint256 requestId,bool ready,uint256 word){
        bytes32 k=entry(r,d);
        IRandom rng=races[k].rng;
        sourceAddress=address(rng);requestId=rewardRequests[k];
        if(requestId!=0)(ready,word)=rng.read(requestId);
    }
    function draw(bytes32 r,address d) external nonReentrant returns(uint){
        bytes32 k=entry(r,d);
        Race storage g=races[k];if(g.stage==3)return g.prize;require(g.stage==2,"ConfirmFirst");
        uint256 requestId=rewardRequests[k];
        if(requestId==0){
            requestId=g.rng.request(r,d);require(requestId!=0,"InvalidRandomRequest");
            rewardRequests[k]=requestId;
            emit RewardRequested(r,d,address(g.rng),requestId);
        }
        (bool ready,uint256 rnd)=g.rng.read(requestId);
        if(!ready)return 0;
        g.stage=3;uint8 e=tier(g.rank,rnd%10000);
        if(e!=0){
            uint8 model=rewardModel(g.pool,e-1,rnd/10000);
            if(model==PAINT_CASE_MODEL)paintCasePrize[k]=true;
            else if(model==STICKER_CASE_MODEL)stickerCasePrize[k]=true;
            else g.prize=_issue(d,model,e-1,r,g.rank);
        }
        emit Reward(r,d,e,g.prize);return g.prize;
    }
}

abstract contract RaceCosmetics {
    Archive public immutable archive;
    constructor(Archive registry) { archive = registry; }

    function drawCosmetic(bytes32 raceId, address driver, string memory domain, uint8 count) internal view returns (uint8) {
        require(archive.race(raceId, driver).stage == 3, "FinishFirst");
        (,,bool ready,uint256 word) = archive.rewardRandomness(raceId, driver);
        require(ready, "RandomnessPending");
        return 1 + uint8(uint256(keccak256(abi.encode(domain, raceId, driver, word))) % count);
    }

    function checkChassis(uint256 chassis) internal view {
        require(archive.ownerOf(chassis) == msg.sender, "NotOwner");
        Archive.Asset memory car = archive.asset(chassis);
        require(car.model == 0 && car.lockId == 0 && archive.busyUntil(chassis) <= block.timestamp, "CarUnavailable");
    }
}

contract PaintShop is RaceCosmetics {
    uint8 public constant COLORS = 6;
    mapping(bytes32 => mapping(address => uint8)) public racePaint;
    mapping(address => uint256) public palette;
    mapping(uint256 => uint8) public chassisPaint;
    mapping(address => uint8) public loanerPaint;

    event PaintAwarded(bytes32 indexed raceId, address indexed driver, uint8 color);
    event Painted(address indexed driver, uint256 indexed chassis, uint8 color);

    constructor(Archive registry) RaceCosmetics(registry) {}

    function awardPaint(bytes32 raceId, address driver) external returns (uint8 color) {
        color = racePaint[raceId][driver];
        if (color != 0) return color;
        require(!archive.boxedFinish(archive.entry(raceId,driver)),"OpenPaintCase");
        color = drawCosmetic(raceId, driver, "RAINPORT_PAINT_V1", COLORS);
        racePaint[raceId][driver] = color;
        palette[driver] |= uint256(1) << color;
        emit PaintAwarded(raceId, driver, color);
    }

    function applyPaint(uint256 chassis, uint8 color) external {
        require(color <= COLORS && (color == 0 || (palette[msg.sender] & (uint256(1) << color)) != 0), "PaintLocked");
        if (chassis == 0) {
            loanerPaint[msg.sender] = color;
        } else {
            checkChassis(chassis);
            chassisPaint[chassis] = color;
        }
        emit Painted(msg.sender, chassis, color);
    }
    function redeemColor(address owner,uint8 color) external {
        require(msg.sender==archive.rewardCases()&&color>0&&color<=COLORS);
        palette[owner]|=uint256(1)<<color;
    }
}

contract StickerShop is RaceCosmetics {
    uint8 public constant DESIGNS = 4;
    mapping(bytes32 => mapping(address => uint8)) public raceSticker;
    mapping(address => uint256) public collection;
    mapping(uint256 => uint8) public chassisSticker;
    mapping(address => uint8) public loanerSticker;
    event StickerAwarded(bytes32 indexed raceId, address indexed driver, uint8 design);
    event StickerApplied(address indexed driver, uint256 indexed chassis, uint8 design);

    constructor(Archive registry) RaceCosmetics(registry) {}

    function awardSticker(bytes32 raceId, address driver) external returns (uint8 design) {
        design = raceSticker[raceId][driver];
        if (design != 0) return design;
        design = drawCosmetic(raceId, driver, "RAINPORT_STICKER_V1", DESIGNS);
        raceSticker[raceId][driver] = design;
        collection[driver] |= uint256(1) << design;
        emit StickerAwarded(raceId, driver, design);
    }

    function applySticker(uint256 chassis, uint8 design) external {
        require(design <= DESIGNS && (design == 0 || (collection[msg.sender] & (uint256(1) << design)) != 0), "StickerLocked");
        if (chassis == 0) loanerSticker[msg.sender] = design;
        else {
            checkChassis(chassis);
            chassisSticker[chassis] = design;
        }
        emit StickerApplied(msg.sender, chassis, design);
    }
}


contract StickerCases is RaceCosmetics {
    uint8 public constant DESIGNS = 20;
    enum Status { Unsettled, Missed, Sealed, Opened, Exported }
    mapping(bytes32 => mapping(address => Status)) public caseState;
    mapping(bytes32 => mapping(address => uint8)) public raceSticker;
    mapping(address => uint256) public collection;
    mapping(uint256 => uint8) public chassisSticker;
    mapping(address => uint8) public loanerSticker;
    uint8 public constant CASE_DENOMINATOR = 20;
    mapping(address => bytes32[]) private awardedCases;

    // On upgrades the operator copies the four-design ledger at this fixed block.
    uint256 public immutable migrationBlock;
    address private immutable installer;
    bool public ready;
    event CaseSettled(bytes32 indexed raceId, address indexed driver, bool received);
    event CaseOpened(bytes32 indexed raceId, address indexed driver, uint8 design);
    event StickerApplied(address indexed driver, uint256 indexed chassis, uint8 design);

    constructor(Archive registry, bool migrate) RaceCosmetics(registry) {
        ready = !migrate;
        migrationBlock = block.number - 1;
        installer = msg.sender;
    }

    function importLegacy(address[] calldata drivers,uint256[] calldata masks,uint8[] calldata loaners,
        uint256[] calldata cars,uint8[] calldata decals) external {
        require(!ready && msg.sender == installer, "MigrationClosed");
        require(drivers.length == masks.length && drivers.length == loaners.length && cars.length == decals.length);
        for (uint i=0;i<drivers.length;i++) {
            require(masks[i]<=30 && loaners[i]<=4);
            collection[drivers[i]]=masks[i];
            loanerSticker[drivers[i]]=loaners[i];
        }
        for (uint i=0;i<cars.length;i++) {
            require(cars[i]!=0 && decals[i]<=4);
            chassisSticker[cars[i]]=decals[i];
        }
    }

    function finishMigration() external {
        require(!ready && msg.sender == installer, "MigrationClosed");
        ready=true;
    }

    function settleCase(bytes32 raceId,address driver) external returns (Status status) {
        require(ready && msg.sender == archive.referee(), "RefereeOnly");
        status=caseState[raceId][driver];
        if(status!=Status.Unsettled) return status;
        require(!archive.boxedFinish(archive.entry(raceId,driver)),"OpenFinishCase");
        uint8 roll=drawCosmetic(raceId,driver,"RAINPORT_STICKER_CASE_V2",CASE_DENOMINATOR);
        bool received=roll==1;
        status=received ? Status.Sealed : Status.Missed;
        caseState[raceId][driver]=status;
        if(received) awardedCases[driver].push(raceId);
        emit CaseSettled(raceId,driver,received);
    }

    function openStickerCase(bytes32 raceId) external returns (uint8 design) {
        Status status=caseState[raceId][msg.sender];
        if(status==Status.Opened) return raceSticker[raceId][msg.sender];
        require(status==Status.Sealed,"NoStickerCase");
        design=drawCosmetic(raceId,msg.sender,"RAINPORT_STICKER_CONTENTS_V1",DESIGNS);
        caseState[raceId][msg.sender]=Status.Opened;
        raceSticker[raceId][msg.sender]=design;
        collection[msg.sender] |= uint256(1) << design;
        emit CaseOpened(raceId,msg.sender,design);
    }
    function exportSealed(bytes32 raceId,address owner) external {
        require(msg.sender==archive.rewardCases()&&caseState[raceId][owner]==Status.Sealed);
        caseState[raceId][owner]=Status.Exported;
    }
    function grantSticker(address owner,uint8 design) external {
        require(msg.sender==archive.rewardCases()&&design>0&&design<=DESIGNS);
        collection[owner]|=uint256(1)<<design;
    }

    function casesOf(address driver,uint offset) external view returns(bytes32[] memory ids,uint8[] memory designs) {
        bytes32[] storage cases=awardedCases[driver];
        uint count=offset<cases.length ? cases.length-offset : 0;
        if(count>64) count=64;
        ids=new bytes32[](count); designs=new uint8[](count);
        for(uint i=0;i<count;i++){
            ids[i]=cases[offset+i];
            designs[i]=raceSticker[ids[i]][driver];
        }
    }

    function applySticker(uint256 chassis,uint8 design) external {
        require(ready && design<=DESIGNS && (design==0 || (collection[msg.sender] & (uint256(1)<<design))!=0),"StickerLocked");
        if(chassis==0) loanerSticker[msg.sender]=design;
        else {checkChassis(chassis); chassisSticker[chassis]=design;}
        emit StickerApplied(msg.sender,chassis,design);
    }
}

// Sealed secondary cases and unused paint are individually owned and quoted in CR.
contract RewardCases is ERC721, ReentrancyGuard {
    enum Kind { None, PaintCase, StickerCase, CarCase, Paint }
    struct Supply { Kind kind; uint8 color; bytes32 raceId; address driver; uint price; uint expiry; uint result; }
    Archive public immutable archive;
    PaintShop public immutable paints;
    StickerCases public immutable stickers;
    uint public count;
    uint public constant CAR_DENOMINATOR=10000;
    mapping(uint=>Supply) private supplies;
    mapping(bytes32=>mapping(address=>uint[3])) private finishes;
    mapping(address=>uint) public openedFinishes;
    mapping(uint=>uint[7]) private assemblies;
    mapping(bytes32=>mapping(address=>uint)) public exportedSticker;
    mapping(bytes32=>mapping(address=>bool)) private claimed;
    event FinishOpened(bytes32 indexed raceId,address indexed driver,uint paintBox,uint stickerBox,uint carBox);
    event SupplyOpened(uint indexed id,address indexed owner,uint result);
    event Quoted(uint indexed id,address indexed seller,uint price,uint expiry);
    event Purchased(uint indexed id,address indexed buyer,address indexed seller,uint price);
    constructor(Archive registry,PaintShop paintShop,StickerCases stickerShop) ERC721("Rainport Supplies","RPBOX"){
        require(address(paintShop.archive())==address(registry)&&address(stickerShop.archive())==address(registry));
        archive=registry;paints=paintShop;stickers=stickerShop;
    }
    function supply(uint id) external view returns(Supply memory,address){return(supplies[id],_ownerOf(id));}
    function finishContents(bytes32 r,address d) external view returns(uint[3] memory){return finishes[r][d];}
    function assemblyOf(uint id) external view returns(uint[7] memory){return assemblies[id];}
    function _issue(address owner,Kind kind,bytes32 raceId,address driver,uint8 color) private returns(uint id){
        id=++count; supplies[id]=Supply(kind,color,raceId,driver,0,0,0);_mint(owner,id);
    }
    function _word(bytes32 raceId,address driver) private view returns(uint){
        (,,bool ready,uint word)=archive.rewardRandomness(raceId,driver);
        require(ready,"RandomnessPending");return word;
    }
    function openFinish(bytes32 raceId) external nonReentrant {
        address driver=msg.sender;
        bytes32 key=archive.entry(raceId,driver);
        Archive.Race memory race=archive.race(raceId,driver);
        require(archive.boxedFinish(key)&&race.stage==3,"FinishFirst");
        uint[3] storage ids=finishes[raceId][driver];
        require(!claimed[raceId][driver]&&ids[0]==0,"AlreadyOpened");
        claimed[raceId][driver]=true;
        uint word=_word(raceId,driver);
        if(race.pool<10||archive.paintCasePrize(key))ids[0]=_issue(driver,Kind.PaintCase,raceId,driver,0);
        bool wonSticker=race.pool>=13 ? archive.stickerCasePrize(key)
            : uint(keccak256(abi.encode("RAINPORT_STICKER_CASE_V2",raceId,driver,word)))%20==0;
        if(wonSticker)ids[1]=_issue(driver,Kind.StickerCase,raceId,driver,0);
        if(openedFinishes[driver]++==0||uint(keccak256(abi.encode("RAINPORT_RED_CASE_V1",raceId,driver,word)))%CAR_DENOMINATOR==0)
            ids[2]=_issue(driver,Kind.CarCase,raceId,driver,0);
        emit FinishOpened(raceId,driver,ids[0],ids[1],ids[2]);
    }
    function wrapSticker(bytes32 raceId) external {
        stickers.exportSealed(raceId,msg.sender);
        exportedSticker[raceId][msg.sender]=_issue(msg.sender,Kind.StickerCase,raceId,msg.sender,0);
    }
    function openSupply(uint id) external nonReentrant {
        require(ownerOf(id)==msg.sender,"NotOwner");
        Supply storage item=supplies[id];
        require(item.price==0||item.expiry<=block.timestamp,"AssetListed");
        _burn(id);
        if(item.kind==Kind.CarCase){
            uint[7] memory ids=archive.issuePrototype(msg.sender,item.raceId,item.driver);
            assemblies[id]=ids;item.result=ids[0];
        }else if(item.kind==Kind.Paint){
            paints.redeemColor(msg.sender,item.color);item.result=item.color;
        }else{
            uint word=_word(item.raceId,item.driver);
            if(item.kind==Kind.PaintCase){
                uint8 color=1+uint8(uint(keccak256(abi.encode("RAINPORT_PAINT_V1",item.raceId,item.driver,word)))%6);
                item.result=_issue(msg.sender,Kind.Paint,item.raceId,item.driver,color);
            }else{
                uint8 design=1+uint8(uint(keccak256(abi.encode("RAINPORT_STICKER_CONTENTS_V1",item.raceId,item.driver,word)))%20);
                stickers.grantSticker(msg.sender,design);item.result=design;
            }
        }
        emit SupplyOpened(id,msg.sender,item.result);
    }
    function quoteSupply(uint id,uint price,uint expiry) external {
        require(ownerOf(id)==msg.sender,"NotOwner");
        require(price<=1e9&&(price==0||(expiry>block.timestamp&&expiry<=block.timestamp+30 days)),"InvalidQuote");
        supplies[id].price=price;supplies[id].expiry=price==0?0:expiry;
        emit Quoted(id,msg.sender,price,supplies[id].expiry);
    }
    function buySupply(uint id,address seller,uint price) external nonReentrant {
        Supply storage item=supplies[id];
        require(ownerOf(id)==seller&&seller!=msg.sender&&price>0&&item.price==price&&item.expiry>block.timestamp,"QuoteChanged");
        uint fee=price*2/100;Credits credits=archive.credits();
        require(credits.transferFrom(msg.sender,seller,price-fee));
        if(fee!=0)require(credits.transferFrom(msg.sender,archive.treasury(),fee));
        _transfer(seller,msg.sender,id);
        emit Purchased(id,msg.sender,seller,price);
    }
    function _update(address to,uint id,address auth) internal override returns(address){
        delete supplies[id].price;delete supplies[id].expiry;
        return super._update(to,id,auth);
    }
    function tokenURI(uint id) public view override returns(string memory){
        _requireOwned(id);
        Supply storage v=supplies[id];
        string[5] memory names=["",unicode"普通车漆宝箱",unicode"贴纸宝箱",unicode"红色整车宝箱 · 港风原型",unicode"普通车漆"];
        string[7] memory colors=["",unicode"灯塔绯红",unicode"潮池翡翠",unicode"深湾钴蓝",unicode"信号明黄",unicode"暮港紫晶",unicode"海雾珍珠"];
        string memory name=v.kind==Kind.Paint?string.concat(names[4]," / ",colors[v.color]):names[uint(v.kind)];
        return string.concat("data:application/json;base64,",Base64.encode(abi.encodePacked('{"name":"',name,' #',Strings.toString(id),'","description":"Rainport Garage","attributes":[{"trait_type":"Race","value":"',Strings.toHexString(uint(v.raceId),32),'"}]}')));
    }
}
