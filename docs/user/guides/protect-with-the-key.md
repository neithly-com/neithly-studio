# Protect a route with the key

For a route that only your programs call.

## 1. Choose the access

Open the workflow, then its **Settings** tab. In **Access**, check that **Protected by the key** is chosen: it is the default of a new route. If you changed it, choose it again and commit.

![The Access setting of a route](../images/en/access-setting.webp)

## 2. Call it

Send the key of the API in the `x-api-key` header. Without it, the answer is 401.

```bash
curl -X POST https://api.example.com/orders -H "x-api-key: $API_KEY"
```

On Dev, the tool makes the key and never shows it: call Dev from the test mode, which sends it for you. On Staging and Production, you set `API_KEY` yourself, 32 characters or more.

## Next

- [Who may call a route](../access.md)
