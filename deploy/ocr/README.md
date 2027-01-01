# bujo OCR on the VPS

Runs the OCR service (`ocr/`) in Docker. The Obsidian plugin on the phone calls it directly, so it needs a bearer token and CORS.

## Run

```
cd deploy/ocr
cp .env.example .env     # then fill in the values; .env is git-ignored
docker compose up -d --build
curl http://127.0.0.1:8090/healthz
```

The port is published on `127.0.0.1` only. Put a TLS reverse proxy on the host in front of it; do not publish the port publicly.

## Environment

| Variable | Needed | Meaning |
| --- | --- | --- |
| `OCR_TOKEN` | yes on the VPS | Bearer token. When set, every endpoint except `GET /healthz` needs `Authorization: Bearer <token>`, else 401. When unset, auth is off (the Railway setup). **Set it before exposing the service through the reverse proxy.** |
| `OCR_CORS_ORIGINS` | no | Comma separated browser origins allowed by CORS. Default `app://obsidian.md,capacitor://localhost` (also when blank). There is no wildcard; `*` is ignored. |
| `OCR_LLM_BASE` | yes | Gateway root of the vision LLM, for example `https://gateway.example/v1`. |
| `OCR_LLM_KEY` | yes | Bearer key for the gateway. |
| `OCR_LLM_MODEL` | no | Model name (default `claude-haiku-5-5`). |
| `OCR_LLM_TIMEOUT` | no | Seconds per gateway request (default 25). |
| `OCR_HOST`, `OCR_PORT` | no | Set by `compose.yml` (`0.0.0.0`, `8090`). |

Compose passes every line of `.env` to the container. A blank value counts as unset for every variable above.

## Web app

If the bujo web app calls this service, set the same `OCR_TOKEN` in the web app's server environment next to `OCR_URL`. The server sends it; it never reaches the browser.

## Generate a token

`openssl rand -hex 32`. Keep it out of git, logs and chat.
