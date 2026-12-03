#!/usr/bin/env node
/**
 * Vigil MCP server.
 *
 * Exposes one tool, `vigil_check_trade`, over MCP stdio so any MCP-capable agent (Claude Code,
 * Cursor, a Solana Agent Kit bot, a custom LangChain/AI SDK agent) can call it as a pre-trade
 * gate before it signs a swap. The tool never signs anything itself — it only returns a
 * verdict and a sourced trace; the calling agent decides whether to proceed.
 *
 * Run: node mcp/server.js
 * Add to an MCP client config as a stdio server, e.g. in Claude Code:
 *   claude mcp add --transport stdio vigil -- node /absolute/path/to/vigil/mcp/server.js
 */
import "dotenv/config";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { checkTrade } from "../src/checkTrade.js";

const TOOL_NAME = "vigil_check_trade";

const server = new Server(
  { name: "vigil", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: TOOL_NAME,
      description:
        "Check a proposed Solana swap against live Coingecko onchain data (price, pool liquidity, " +
        "holder concentration) and live Solana mint/freeze authority state before signing it. " +
        "Returns ALLOW, WARN, or BLOCK with a reasoned, sourced trace. Call this before building " +
        "or signing any swap transaction.",
      inputSchema: {
        type: "object",
        properties: {
          outputMint: { type: "string", description: "SPL mint address of the token being bought" },
          poolAddress: { type: "string", description: "GeckoTerminal pool address the swap routes through" },
          outputAmountTokens: { type: "number", description: "Quoted output amount, in tokens" },
          quotedOutputUsd: { type: "number", description: "Quoted output value in USD from the swap aggregator" },
        },
        required: ["outputMint", "poolAddress", "outputAmountTokens", "quotedOutputUsd"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name !== TOOL_NAME) {
    throw new Error(`Unknown tool: ${request.params.name}`);
  }
  const trade = request.params.arguments;
  try {
    const result = await checkTrade(trade);
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      isError: result.verdict === "BLOCK",
    };
  } catch (err) {
    return {
      content: [{ type: "text", text: `Vigil could not evaluate this trade: ${err.message}` }],
      isError: true,
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
