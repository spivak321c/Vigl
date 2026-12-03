/**
 * Place this gate at the only path that can build or sign a trade.
 * By default only ALLOW reaches the callback; WARN requires explicit approval.
 */
import { checkTrade } from "./checkTrade.js";

export async function withTradeGate(trade, execute, options = {}) {
  if (typeof execute !== "function") {
    throw new TypeError("execute must be a function that builds and signs the transaction.");
  }
  const { allowWarn = false, ...checkOptions } = options;
  const decision = await checkTrade(trade, checkOptions);
  const permitted = decision.verdict === "ALLOW" || (decision.verdict === "WARN" && allowWarn === true);
  if (!permitted) {
    return { executed: false, decision, execution: null };
  }
  const execution = await execute({ trade, decision });
  return { executed: true, decision, execution };
}
