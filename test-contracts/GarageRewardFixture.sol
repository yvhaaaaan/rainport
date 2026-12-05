// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

contract GarageRewardFixture {
    uint256 private next;
    mapping(address=>bool) private used;
    mapping(uint256=>uint256) private words;
    constructor(){require(block.chainid==0x525047||block.chainid==0x525054||block.chainid==31337);}
    function request(bytes32 race,address driver) external returns(uint256 id){
        bool winBox=!used[driver];
        used[driver]=true;
        // Always select a chassis in the rainport pool, regardless of the finisher's rank.
        bool assembly=block.chainid==0x525047;
        uint256 word=assembly?1036000:196000;
        uint256 step=assembly?1100000:200000;
        while((uint256(keccak256(abi.encode("RAINPORT_STICKER_CASE_V2",race,driver,word)))%20==0)!=winBox)word+=step;
        id=++next;words[id]=word;
    }
    function read(uint256 id) external view returns(bool,uint256){return(id>0&&id<=next,words[id]);}
}
