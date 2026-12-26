import type { Address, Hex } from 'viem';
export type CadinalDeployment = { chainId:19480; router:Address; factory:Address; routerHash:Hex; factoryHash:Hex };
// Populate only from reviewed public QMS deployment evidence, never API/user input.
// Cadinal factory and router on the reset QMS testnet. Discover pools from this factory only.
export const CADINAL_LIQUIDITY_DEPLOYMENT: CadinalDeployment | null = {
 chainId:19480,
 factory:'0x0EBd9c9523fBD5F4DaCC7c46EC56E7e4A215792a',
 router:'0x7f627910EcD3e89aAb79519C90Cb6CAa96e327c1',
 factoryHash:'0x5fad43fd93b2fa69bcfbaade36a9efad3aa62d24cdf038b1288f34542a3a449f',
 routerHash:'0x147eb2d0ac7320e60dcc5cf06be48dd9f6343502b05e76c6cac47d5bf8b19277',
};
