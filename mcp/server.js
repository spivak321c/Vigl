#!/usr/bin/env node
/** MCP read-only interface. A BLOCK verdict is a policy result, not a transport error. */
import "dotenv/config";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { checkTrade } from "../src/checkTrade.js";

const TOOL_NAME = "vigil_check_trade";
const server = new Server({name:"vigil",version:"0.2.0"},{capabilities:{tools:{}}});
server.setRequestHandler(ListToolsRequestSchema,async()=>({
  tools:[{
    name:TOOL_NAME,
    description:"Evaluate a proposed Solana swap before transaction construction or signing. Returns ALLOW, WARN or BLOCK with five sourced signals. Missing source data fails closed. The caller must enforce the verdict.",
    inputSchema:{
      type:"object",
      properties:{
        outputMint:{type:"string",description:"SPL mint address of the token being bought"},
        poolAddress:{type:"string",description:"GeckoTerminal pool address used by the swap route"},
        outputAmountTokens:{type:"number",description:"Quoted output amount in tokens"},
        quotedOutputUsd:{type:"number",description:"Quoted output value in USD from the aggregator"}
      },
      required:["outputMint","poolAddress","outputAmountTokens","quotedOutputUsd"],
      additionalProperties:false
    }
  }]
}));
server.setRequestHandler(CallToolRequestSchema,async(request)=>{
  if(request.params.name!==TOOL_NAME) return {content:[{type:"text",text:"Unknown tool: "+request.params.name}],isError:true};
  try {
    const result=await checkTrade(request.params.arguments);
    return {content:[{type:"text",text:JSON.stringify(result,null,2)}]};
  } catch(error) {
    return {content:[{type:"text",text:"Vigil could not evaluate this request: "+error.message}],isError:true};
  }
});
await server.connect(new StdioServerTransport());
