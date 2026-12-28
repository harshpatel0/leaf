# Starter: each person signs in as themselves

A card for a service with accounts. Copy it with [`leafcards.ts`](../leafcards.ts), then replace the made-up service in [`service.ts`](service.ts).

Each person has an [access key](../README.md#access-keys), which says who's asking, and their own sign-in to the service, kept on your server. Cards have no password field, so they sign in on a web page the server hosts.

```bash
bun test ./tools/card-kits/starter
bun tools/card-kits/starter/admin.ts add sam      # prints Sam's key
PUBLIC_URL=https://cards.example.com bun tools/card-kits/starter/server.ts
```

Leaf only opens `https` links. Without `PUBLIC_URL`, `admin.ts connect sam` asks for the token on the server instead.

It listens on `localhost`: set `HOST=0.0.0.0` to reach it from your phone. Tokens are saved as plain text, in a file only the server's user can read.
