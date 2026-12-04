import fs from 'node:fs';
import solc from 'solc';
import {ContractFactory} from 'ethers';

// Isolated Ganache acceptance only. Pick known test words for otherwise rare UI paths.
export async function useRewardFixture(game){
  const source=fs.readFileSync(new URL('./test-contracts/GarageRewardFixture.sol',import.meta.url),'utf8');
  const result=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'Fixture.sol':{content:source}},
    settings:{evmVersion:'shanghai',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
  const compiled=result.contracts['Fixture.sol'].GarageRewardFixture;
  const fixture=await new ContractFactory(compiled.abi,compiled.evm.bytecode.object,game.signers['裁判']).deploy();
  await fixture.waitForDeployment();
  await (await game.arc.setRandomSource(fixture.target)).wait();
  return fixture.target;
}
