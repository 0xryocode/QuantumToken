import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'Quantum Token',
  projectId: '5b781f9c1fd049b793c8f1a93b4d579b',
  chains: [sepolia],
  ssr: false,
});
