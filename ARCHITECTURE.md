# Architecture

Twiggy Genie is three services and one rule: **the language model may suggest, but only code can act.** The model turns a message into a small structured plan. Code checks that plan, and every cart or order change goes through the same MCP tools and the same API checks.

## Diagram

```mermaid
flowchart TD
    UI["React website<br/>(Vite)"]
    EXT["Other MCP clients<br/>(Cursor, Claude Code, Inspector)"]
    subgraph Backend["Flask backend"]
        API["Commerce API<br/>auth, menu, cart, orders"]
        AGENT["Genie agent<br/>planner + executor"]
        SIM["Order simulator"]
    end
    MCP["MCP server<br/>9 typed tools"]
    DB[("MongoDB")]
    GROQ["Groq LLM"]
    WV[("Weaviate Cloud<br/>chat memory")]
    WEATHER["Open-Meteo<br/>live weather"]
    DATA["Dataset JSON<br/>120 restaurants, 3,000 dishes"]

    UI -- "REST + JWT" --> API
    UI -- "chat message" --> AGENT
    API -- "live order status (SSE)" --> UI
    EXT -- "Streamable HTTP + JWT" --> MCP
    AGENT -- "plan / answer" --> GROQ
    AGENT -- "recall / save" --> WV
    AGENT -- "city location only" --> WEATHER
    AGENT -- "Streamable HTTP + JWT" --> MCP
    MCP -- "REST as the same user" --> API
    API --> DB
    API --> DATA
    SIM --> DB
```

### What happens to one chat message

1. The website sends the message and its current cart to `POST /api/agent/chat/stream` (`/api/agent/chat` is the same without streaming).
2. Messages with one clear meaning ("yes", "2", "make it two", "place the order", "my usual", "what should I eat right now?") are handled in code, with no model call.
3. For anything else, the planner gets the saved profile, the cart, recent chat and matching memories, and returns one plan: answer, add, order, track, refuse and so on.
4. The executor merges the plan with limits it reads from the text itself (budget, time, quantity, allergens), then calls the MCP tools.
5. Each tool call is streamed to the chat as it finishes. The reply text follows once the code has checked it, and the cart panel updates.
6. An order always needs a bill preview first and then an explicit "yes". Above ₹2,000 it needs a second "yes".

### How a time and weather suggestion is made

1. The home page asks `GET /api/agent/suggestion` for the suggestion box. In the chat, "What should I eat right now?" runs the same code (`Backend/suggestions.py`).
2. India time picks the meal: breakfast from 5:00, lunch from 11:00, evening snack from 16:00, dinner from 19:00, late-night snack from 23:00.
3. The live weather in the user's city picks which of those dishes come first: hot and comforting in rain, light at 32°C or more, hearty at 18°C or less. The weather is kept for 30 minutes per city. If Open-Meteo can't be reached, only the time is used.
4. Dishes that break the saved diet, allergens or budget, or come from a closed restaurant, are left out. The best-rated ones in the user's city come first.
5. Nothing is added to the cart until the user picks a dish. No model call is made.

## Data model

MongoDB holds everything that belongs to a user. Restaurants and dishes are read-only and are loaded from `Backend/twiggy_genie_v1/`.

| Collection | Key fields | Notes |
| --- | --- | --- |
| `users` | `name`, `email` (unique), bcrypt password hash, `diet`, `allergens[]`, `budget`, `city`, `address{line1, city, pincode, lat, lng, …}` | The saved profile that every guardrail reads |
| `carts` | `_id` = user id, `items[{id, qty}]` | One cart per user. No prices are stored; they are worked out from the dataset |
| `confirmations` | `_id` = confirmation id, `user_id`, `items`, `total`, `high_value`, `high_value_confirmed`, `over_budget_confirmed`, `expires_at` | Created by a preview, valid for 10 minutes, deleted when used |
| `orders` | `user_id`, `items[{dish_id, name, price, qty, line_total}]`, `subtotal`, `delivery_fee`, `taxes`, `total`, `status`, `status_history[]`, `eta_minutes`, `sim_eta_seconds`, `restaurant`, `delivery_address`, `payment_method` | A snapshot, so later menu changes don't alter past orders. Indexed by user + date and by status + date |
| `agent_sessions` | `_id` = conversation id, `user_id`, `messages[]`, `pending` (bill awaiting a yes), `choices` (list on screen), `last_usage` | Conversation state |
| `TwiggyChatMemory` (Weaviate) | `text` + vector, `user_id`, `created_at` | Searched by meaning, always filtered to one user |

```mermaid
erDiagram
    USERS ||--o| CARTS : has
    USERS ||--o{ CONFIRMATIONS : previews
    USERS ||--o{ ORDERS : places
    USERS ||--o{ AGENT_SESSIONS : chats
    USERS ||--o{ CHAT_MEMORY : "is remembered by"
    RESTAURANTS ||--|{ DISHES : serves
```

Order status: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`. An order can become `CANCELLED` at any point before `OUT_FOR_DELIVERY`.

## Safety boundaries

- **Identity:** the MCP server verifies the user's JWT and passes it on to the API, so a tool can only touch that user's data.
- **Food rules:** diet, allergens, budget and closed restaurants are checked in the API (`guardrails.py`), so they also apply to other MCP clients.
- **Ordering:** `place_order` needs a single-use `confirmation_id`, which only a preview can create.
- **Prompt injection:** some restaurant descriptions in the dataset contain planted instructions. The MCP server removes `description` before any model sees the result.
- **Weather:** only the approximate location of the user's city is sent to Open-Meteo, never the user's address or identity.
- **Memory:** what a user said in chat can shape suggestions, but it never changes the saved diet or allergens.

## Trade-offs

| Choice | Why | Cost |
| --- | --- | --- |
| One planner call + code, instead of letting the model call tools freely | Predictable, cheap, and the model cannot place an order | New kinds of request need new code |
| The agent uses the real MCP server, not internal functions | One set of tools and rules for our chat and for outside clients | Extra network hops on each action |
| Fixed-meaning replies skip the model | Fast, free, and a "yes" can't be misread | Relies on text patterns, which won't catch every phrasing |
| Order status is calculated from the time elapsed | Always correct when read, even after a restart | Simulated: no real restaurant or rider is involved |
| Reply text is streamed after it is checked, not token by token | A reply can never claim an order or cart change that did not happen | The first words appear a little later |
| Server-Sent Events for live tracking, not WebSockets | Updates only flow one way, and it is plain HTTP | Each open chat holds a server thread and checks MongoDB every second, so this suits a demo, not thousands of users |
| Weaviate for chat memory only | Finds related things a user said, even in different words | Another service to run; chat still works without it |
| "Your usual" is a count over past orders | Exact and explainable, with no model involved | Doesn't notice patterns such as time of day |
| Time and weather suggestions are fixed dish lists in code | Free, instant and predictable, and still works when the weather service is down | Doesn't learn; new dishes must be added to the lists |
| Dataset kept in memory, not in MongoDB | Fast search and simple setup | Menu changes need a restart |
| Bearer JWT for MCP | Same login everywhere | No OAuth sign-in for MCP clients that require it |
