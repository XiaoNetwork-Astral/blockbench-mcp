# Blockbench MCP Installation and Connection

Run `bun install --frozen-lockfile --ignore-scripts` and `bun run build`. In Blockbench, select “File → Plugins → Load Plugin from File” and load `dist/blockbench_mcp.js`. Keep the filename unchanged.

## Connect a client

Choose Streamable HTTP in your MCP client and enter `http://127.0.0.1:3000/bb-mcp`. Bearer authentication is enabled by default. Copy the token from Blockbench's “Blockbench MCP” settings to the client's secret store. The client sends `Authorization: Bearer <token>` with each request.

Use `list_projects` to verify the connection without changing a model. After changing the bind address, port, path, authentication, or token, restart the MCP server from Blockbench's Tools menu and reconnect the client.

## Optional client examples

Keep configuration local to your client. Do not put tokens in project files. For example, a Codex client can read the token from an environment variable.

```toml
[mcp_servers.blockbench]
url = "http://127.0.0.1:3000/bb-mcp"
bearer_token_env_var = "BLOCKBENCH_MCP_TOKEN"
```

VS Code users can put the following in their personal MCP configuration to enter the token when prompted.

```json
{
  "servers": {
    "blockbench": {
      "type": "http",
      "url": "http://127.0.0.1:3000/bb-mcp",
      "headers": {"Authorization": "Bearer ${input:blockbench-mcp-token}"}
    }
  },
  "inputs": [
    {
      "type": "promptString",
      "id": "blockbench-mcp-token",
      "description": "Blockbench MCP token",
      "password": true
    }
  ]
}
```
