const refreshQuote = 'Please refresh to fetch a new quote.';
const gasBalance = 'Not enough QMS to cover the amount and network fees.';
const noRoute = 'No route available. Try a different amount or pair.';

const messages = new Map<string, string>([
  ['INSUFFICIENT_NATIVE_BALANCE', 'Insufficient QMS balance.'],
  ['INSUFFICIENT_TOKEN_BALANCE', 'Insufficient token balance.'],
  ['INSUFFICIENT_LP_BALANCE', 'Insufficient LP balance.'],
  ['INSUFFICIENT_NATIVE_GAS', gasBalance],
  ['INSUFFICIENT_LIQUIDITY', 'Not enough liquidity. Try a smaller amount.'],
  ['AMOUNT_TOO_SMALL', 'Enter a larger amount.'],
  ['NO_AVAILABLE_QUOTES', noRoute],
  ['NO_ROUTE', noRoute],
  ['NO_DIRECT_POOL', 'No pool is available for this pair.'],
  ['POOL_READ_UNAVAILABLE', 'Pool details are temporarily unavailable.'],
  ['SIMULATION_FAILED', 'This transaction may fail. Check the amount and your balance.'],
  ['INVALID_GAS_STATE', 'Network fees are unavailable. Please try again.'],
  ['BLOCK_REORG', refreshQuote],
  ['QUOTE_EXPIRED', refreshQuote],
  ['QUOTE_EXPIRED_OR_UNKNOWN', refreshQuote],
  ['QUOTE_TIMEOUT', refreshQuote],
  ['PRICE_MOVED_REQUOTE', refreshQuote],
  ['ROUTE_CHANGED_REQUOTE', refreshQuote],
  ['PREPARATION_EXPIRED', 'Transaction expired. Prepare it again.'],
]);

// Only local copy can reach the UI, even when a provider returns a raw error.
export class RequestError extends Error {
  readonly expired: boolean;
  constructor(code: unknown, status: number) {
    const message = typeof code === 'string' ? messages.get(code) : undefined;
    super(message ?? (status === 429 ? 'Too many requests. Please wait a moment.'
      : 'Request unavailable. Please try again later.'));
    this.expired = code === 'QUOTE_EXPIRED' || code === 'QUOTE_EXPIRED_OR_UNKNOWN' || code === 'PREPARATION_EXPIRED';
  }
}

const localMessages = new Map<string, string>([
  ['Invalid response timing.', 'Check your device clock and refresh the page.'],
  ['No available routes.', noRoute],
  ['Not enough native QMS for transaction value and gas.', gasBalance],
  ['Balance is too low after reserving QMS for gas.', gasBalance],
  ['Gas estimate changed. Prepare again.', 'Network fees changed. Prepare again.'],
  ['Gas price unavailable.', 'Network fees are unavailable. Please try again.'],
  ['Transaction does not match your reviewed request.', 'Transaction details changed. Review them again.'],
  ['Contract identity check failed.', 'Could not verify this contract. Transaction blocked.'],
  ['Wrong wallet network.', 'Switch to QMS Testnet.'],
  ['Wallet account or network changed.', 'Wallet changed. Prepare again.'],
  ['Wallet changed or review expired. Prepare again.', 'Wallet changed or review expired. Prepare again.'],
  ['Enter a valid transaction hash.', 'Enter a valid transaction hash.'],
  ['This transaction was not sent by the connected account.', 'This transaction belongs to another wallet.'],
  ['Transaction not found by your wallet. Check the hash and network.', 'Transaction not found. Check the hash and network.'],
  ['Request declined in your wallet. You can try again.', 'Wallet request declined.'],
  ['A request is already pending. Open your wallet to finish it.', 'Open your wallet to finish the pending request.'],
  ['Wallet changed. Please sign in again.', 'Wallet changed. Please sign in again.'],
]);

export function userError(error: unknown, fallback: string): string {
  if (error instanceof RequestError) return error.message;
  if (error && typeof error === 'object' && 'code' in error) {
    switch (error.code) {
      case 4001: return 'Wallet request declined.';
      case -32002: return 'Open your wallet to finish the pending request.';
      case 4900: return 'Your wallet is offline. Reconnect to continue.';
      case 4901: return 'Switch to QMS Testnet.';
    }
  }
  return error instanceof Error ? localMessages.get(error.message) ?? fallback : fallback;
}
