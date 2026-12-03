/**
 * Reads real Solana mint state directly from an RPC node — the on-chain ground truth that
 * Vigil cross-checks against Coingecko's market data. This is what makes a BLOCK verdict
 * mean something: mint/freeze authority is read from the token mint account itself, not
 * inferred from market data.
 *
 * Requires @solana/web3.js and @solana/spl-token (devDependencies/dependencies in package.json).
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { getMint, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

export class SolanaReader {
  /**
   * @param {object} opts
   * @param {string} [opts.rpcUrl]
   * @param {object} [opts.fixtures] - { [`mint:${address}`]: { mintAuthorityActive, freezeAuthorityActive } }
   */
  constructor({ rpcUrl = "https://api.mainnet-beta.solana.com", fixtures = null } = {}) {
    this.rpcUrl = rpcUrl;
    this.connection = new Connection(rpcUrl, "confirmed");
    this.fixtures = fixtures;
  }

  /**
   * Returns whether the mint and freeze authorities are still live for an SPL token mint.
   * Tries the classic Token program first, then Token-2022 (common for newer Solana tokens).
   */
  async mintAuthorityState(mintAddress) {
    const cacheKey = `mint:${mintAddress}`;
    if (this.fixtures && Object.prototype.hasOwnProperty.call(this.fixtures, cacheKey)) {
      return { ...this.fixtures[cacheKey], mode: "fixture", endpoint: "solana-rpc (fixture)" };
    }
    const pubkey = new PublicKey(mintAddress);
    let mint;
    let programUsed = "token";
    try {
      mint = await getMint(this.connection, pubkey, "confirmed", TOKEN_PROGRAM_ID);
    } catch {
      mint = await getMint(this.connection, pubkey, "confirmed", TOKEN_2022_PROGRAM_ID);
      programUsed = "token-2022";
    }
    return {
      mintAuthorityActive: mint.mintAuthority !== null,
      freezeAuthorityActive: mint.freezeAuthority !== null,
      program: programUsed,
      mode: "live",
      endpoint: this.rpcUrl,
    };
  }
}
