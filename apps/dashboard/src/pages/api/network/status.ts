import type { NextApiRequest, NextApiResponse } from 'next';

type ChainStatusResponse = {
  configured: boolean;
  connected: boolean;
  chainId: string | null;
  latestBlockHeight: string | null;
  error: string | null;
};

type CometBftStatus = {
  result?: {
    node_info?: { network?: string };
    sync_info?: { latest_block_height?: string };
  };
};

function unavailable(configured: boolean, error: string | null = null): ChainStatusResponse {
  return {
    configured,
    connected: false,
    chainId: null,
    latestBlockHeight: null,
    error
  };
}

export default async function networkStatusApi(
  request: NextApiRequest,
  response: NextApiResponse<ChainStatusResponse>
): Promise<void> {
  response.setHeader('Cache-Control', 'no-store');

  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    response.status(405).json(unavailable(false, 'Method not allowed'));
    return;
  }

  const configuredUrl = process.env.NEXORA_CHAIN_RPC_URL;
  if (!configuredUrl) {
    response.status(200).json(unavailable(false));
    return;
  }

  let statusUrl: URL;
  try {
    const baseUrl = new URL(configuredUrl);
    if (
      (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') ||
      baseUrl.username ||
      baseUrl.password ||
      baseUrl.search ||
      baseUrl.hash
    ) {
      response.status(200).json(unavailable(true, 'Invalid chain RPC URL configuration'));
      return;
    }
    statusUrl = new URL('/status', baseUrl);
  } catch {
    response.status(200).json(unavailable(true, 'Invalid chain RPC URL configuration'));
    return;
  }

  try {
    const rpcResponse = await fetch(statusUrl, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(3500)
    });
    if (!rpcResponse.ok) {
      response.status(200).json(unavailable(true, 'Configured chain RPC is unreachable'));
      return;
    }

    const payload = (await rpcResponse.json()) as CometBftStatus;
    const chainId = payload.result?.node_info?.network;
    const latestBlockHeight = payload.result?.sync_info?.latest_block_height;

    if (
      typeof chainId !== 'string' ||
      chainId.length === 0 ||
      typeof latestBlockHeight !== 'string' ||
      !/^\d+$/.test(latestBlockHeight)
    ) {
      response.status(200).json(unavailable(true, 'Chain RPC returned an unexpected status response'));
      return;
    }

    response.status(200).json({
      configured: true,
      connected: true,
      chainId,
      latestBlockHeight,
      error: null
    });
  } catch {
    response.status(200).json(unavailable(true, 'Configured chain RPC is unreachable'));
  }
}
