// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

// Subscription coordinator ABI for Chainlink VRF v2.5.
// https://docs.chain.link/vrf/v2-5/subscription/get-a-random-number
interface ISubscriptionCoordinator {
    struct RandomWordsRequest {
        bytes32 keyHash;
        uint256 subId;
        uint16 requestConfirmations;
        uint32 callbackGasLimit;
        uint32 numWords;
        bytes extraArgs;
    }
    function requestRandomWords(RandomWordsRequest calldata req) external returns(uint256);
}

interface IArchiveRandomSource {
    function source() external view returns(address);
}

contract RainportVRF {
    ISubscriptionCoordinator public immutable coordinator;
    uint256 public immutable subscriptionId;
    bytes32 public immutable keyHash;
    uint16 public immutable confirmations;
    bool public immutable nativePayment;
    address private immutable deployer;
    address public archive;
    uint32 public constant CALLBACK_GAS_LIMIT=120_000;
    bytes4 private constant EXTRA_ARGS_V1=bytes4(keccak256("VRF ExtraArgsV1"));

    struct Answer {uint8 status;uint256 value;} // 1 awaiting callback, 2 fulfilled
    mapping(uint256=>Answer) private answers;
    mapping(bytes32=>mapping(address=>uint256)) public requestIdFor;

    event ArchiveBound(address indexed archive);
    event Requested(uint256 indexed requestId,bytes32 indexed race,address indexed driver);
    event Fulfilled(uint256 indexed requestId,uint256 value);

    constructor(address coordinator_,uint256 subscriptionId_,bytes32 keyHash_,uint16 confirmations_,bool nativePayment_){
        require(coordinator_.code.length!=0&&subscriptionId_!=0&&keyHash_!=0,"InvalidVRFConfig");
        require(confirmations_>=3&&confirmations_<=200,"InvalidVRFConfirmations");
        deployer=msg.sender;
        coordinator=ISubscriptionCoordinator(coordinator_);
        subscriptionId=subscriptionId_;
        keyHash=keyHash_;
        confirmations=confirmations_;
        nativePayment=nativePayment_;
    }

    function bindArchive(address registry) external {
        require(msg.sender==deployer&&archive==address(0),"ArchiveBindingClosed");
        require(IArchiveRandomSource(registry).source()==address(this),"ArchiveSourceMismatch");
        archive=registry;
        emit ArchiveBound(registry);
    }

    function request(bytes32 race,address driver) external returns(uint256 requestId){
        require(msg.sender==archive,"ArchiveOnly");
        require(requestIdFor[race][driver]==0,"RandomnessAlreadyRequested");
        requestId=coordinator.requestRandomWords(ISubscriptionCoordinator.RandomWordsRequest({
            keyHash:keyHash,subId:subscriptionId,requestConfirmations:confirmations,
            callbackGasLimit:CALLBACK_GAS_LIMIT,numWords:1,
            extraArgs:abi.encodeWithSelector(EXTRA_ARGS_V1,nativePayment)
        }));
        require(requestId!=0&&answers[requestId].status==0,"InvalidRequestId");
        requestIdFor[race][driver]=requestId;
        answers[requestId].status=1;
        emit Requested(requestId,race,driver);
    }

    // The coordinator validates the VRF proof. Its callback only stores the first
    // result. Minting is permissionless in Archive and can resume independently.
    function rawFulfillRandomWords(uint256 requestId,uint256[] calldata values) external {
        require(msg.sender==address(coordinator),"CoordinatorOnly");
        Answer storage answer=answers[requestId];
        if(answer.status!=1||values.length!=1)return;
        answer.value=values[0];
        answer.status=2;
        emit Fulfilled(requestId,values[0]);
    }

    function read(uint256 requestId) external view returns(bool ready,uint256 value){
        Answer storage answer=answers[requestId];
        return (answer.status==2,answer.value);
    }
}
