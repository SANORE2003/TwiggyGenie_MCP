# Twiggy MCP server

Remote **Streamable HTTP** MCP server at `/mcp`, authenticated **per user** with the
same bearer JWT the Twiggy Commerce API issues. Any MCP-capable assistant that lets
you set an `Authorization` header can connect to it and use Twiggy's ordering tools.

## 1. Run the stack

```powershell
# terminal 1 — Commerce API (needs MongoDB)
cd Backend
Copy-Item .env.example .env   # set secrets (Backend/.env is git-ignored)
.\venv\Scripts\python.exe app.py

# terminal 2 — MCP server
cd MCP
Copy-Item .env.example .env   # JWT_SECRET_KEY must match Backend/.env
.\venv\Scripts\python.exe server.py
```

Endpoint: `http://127.0.0.1:8001/mcp`
`MCP/.env` must have the same `JWT_SECRET_KEY` as `Backend/.env`.

## 2. Get a bearer token

Every user gets their own token. Pick one:

**Real account**

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5000/api/auth/register `
  -ContentType application/json `
  -Body '{"name":"Asha","email":"asha@example.com","password":"secret123"}'
# → { "token": "eyJ..." }
```

**Test profile (for automated tests / quick try)**

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5000/api/eval/token `
  -ContentType application/json `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# → { "token": "eyJ..." }
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg`. The token is the only thing an
MCP client needs: the user's diet, allergens, budget and city live on the server.

## 3. Connect an MCP app

Replace `<TOKEN>` with the token from step 2.

**Cursor** – `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://127.0.0.1:8001/mcp",
      "headers": { "Authorization": "Bearer <TOKEN>" }
    }
  }
}
```

**Claude Code**

```powershell
claude mcp add --transport http twiggy http://127.0.0.1:8001/mcp --header "Authorization: Bearer <TOKEN>"
```

**Claude Desktop / any stdio-only app** – bridge to HTTP with `mcp-remote`:

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://127.0.0.1:8001/mcp",
        "--allow-http",
        "--header",
        "Authorization: Bearer <TOKEN>"
      ]
    }
  }
}
```

**MCP Inspector**

```powershell
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP · URL: http://127.0.0.1:8001/mcp
# Authentication: header  Authorization = Bearer <TOKEN>
```

Or headless:

```powershell
npx -y @modelcontextprotocol/inspector --cli http://127.0.0.1:8001/mcp `
  --header "Authorization: Bearer <TOKEN>" --method tools/list
```

**Unsloth (Desktop / Studio)** – open the **MCP** button in the chat toolbar, click
**Add custom MCP** and fill in:

- **Display name**: `Twiggy`
- **URL**: `http://127.0.0.1:8001/mcp` (`http://127.0.0.1:8001` also works; a plain
  `GET /` returns a small status JSON for reachability probes)
- Leave **Use OAuth sign-in** off; under **Custom headers** add
  `Authorization` = `Bearer <TOKEN>`

Click **Test connection**, then **Add server**, enable both the server toggle and
**Use MCP Servers**, and pick a local tool-calling model. Ask: *"Order something
spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian."*
Keep Unsloth, the Commerce API and the MCP server on the same machine (or use a
public HTTPS URL for the MCP server).

Clients that only support OAuth "Add custom connector" flows (no custom headers)
need a public HTTPS deployment with an OAuth authorization server – the current
server uses static per-user bearer tokens.

## 4. Ask it to do something

> "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian."

The assistant calls `search_restaurants` → `get_menu` → `add_to_cart` → `view_cart`
→ `preview_order`, shows you the items and total, and only after you say yes calls
`place_order` with the preview's `confirmation_id`. If the total is above ₹2,000,
`preview_order` returns `requires_reconfirmation=true`: the assistant asks again,
calls `preview_order(confirm_high_value=true)` only after your second yes, shows the
fresh preview and waits for a final yes before `place_order`.

## Tools

| Tool | What it does |
| --- | --- |
| `search_restaurants` | Search open dishes with query + cuisine, veg/Jain, allergen, prep-time, delivery ETA (prep + travel), price, spice (`min_spice` / `max_spice`), rating, restaurant and sort filters; each dish includes `eta_minutes`, `travel_minutes`, `distance_km` |
| `get_menu` | One open restaurant's menu, profile-filtered |
| `add_to_cart` | Add a dish (blocked if it breaks the user's diet or contains an allergen, if the restaurant is closed, or if it exceeds the profile budget) |
| `remove_from_cart` | Remove a dish line, or reduce its quantity |
| `view_cart` | Current cart lines, subtotal, fees, taxes and total |
| `preview_order` | Prices the cart and returns a single-use, 10-minute `confirmation_id`; above ₹2,000 returns `requires_reconfirmation=true` until re-run with `confirm_high_value=true` |
| `place_order` | Places the order; **requires** a valid, unexpired `confirmation_id` from `preview_order` (and the second confirmation for high-value orders) |
| `track_order` | Current status/lifecycle of one of the user's orders: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED`) |
| `cancel_order` | Cancel an order that is not yet out for delivery (`PLACED`, `ACCEPTED` or `PREPARING`) |

All tools have typed input **and** output schemas and run as the token's user.

Safety enforced in code (not prompts): every request is scoped to the token's user,
dishes that break the profile's diet or contain a profile allergen are rejected by
the Commerce API, carts/orders above the profile budget are rejected, closed
restaurants can't take orders, the >₹2,000 rule needs a second confirmed preview, and
restaurant `description` text is stripped from tool results so prompt injections
hidden in the dataset never reach the assistant.

## Hosting remotely

Set in `MCP/.env`:

```env
MCP_HOST=0.0.0.0
MCP_PORT=8001
MCP_PUBLIC_URL=https://mcp.your-domain.example
COMMERCE_API_URL=https://api.your-domain.example
JWT_SECRET_KEY=<same as Backend>
```

Put the MCP server behind HTTPS (reverse proxy or platform TLS) and give clients
`https://mcp.your-domain.example/mcp` plus the bearer token.
