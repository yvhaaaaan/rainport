// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;
import "../RainportVRF.sol";

// Local integration fixture. The operator supplies words and this contract
// does not generate or verify a cryptographic VRF proof.
contract LocalVRFCoordinator is ISubscriptionCoordinator {
    address public immutable operator;
    address public consumer;
    uint256 public nextId;
    mapping(uint256=>address) private callbacks;
    event RequestParameters(uint256 indexed id,bytes32 keyHash,uint256 subId,uint16 confirmations,uint32 gasLimit,uint32 numWords,bytes extraArgs);

    constructor(){
        require(block.chainid==0x525054||block.chainid==31337||block.chainid==1337,"DevelopmentChainOnly");
        operator=msg.sender;
    }
    function addConsumer(uint256 id,address user) external {
        require(msg.sender==operator&&id==7);consumer=user;
    }
    function requestRandomWords(RandomWordsRequest calldata req) external returns(uint256 id){
        require(msg.sender==consumer&&req.subId==7,"UnknownConsumer");
        id=++nextId;callbacks[id]=msg.sender;
        emit RequestParameters(id,req.keyHash,req.subId,req.requestConfirmations,
            req.callbackGasLimit,req.numWords,req.extraArgs);
    }
    function fulfill(uint256 id,uint256 value) external {
        require(msg.sender==operator&&callbacks[id]!=address(0));
        uint256[] memory words=new uint256[](1);words[0]=value;
        RainportVRF(callbacks[id]).rawFulfillRandomWords{gas:120_000}(id,words);
    }
}
