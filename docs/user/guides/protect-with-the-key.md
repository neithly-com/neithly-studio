# Protect a route with the key

For a route that only your programs call.

## 1. Choose the access

Open the workflow, then its **Settings** tab. In **Access**, choose **Protected by the key**, and commit.

## 2. Call it

Send the key of the API in the `x-api-key` header. Without it, the answer is 401.

```bash
curl -X POST https://api.example.com/orders -H "x-api-key: $API_KEY"
```

On Dev, the test mode sends the key for you. On Staging and Production, you set `API_KEY` yourself, 32 characters or more.

## Next

- [Who may call a route](../access.md)
