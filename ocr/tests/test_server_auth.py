"""Bearer auth and CORS of the HTTP service. The page reader is a fake and counts its calls."""
import http.client
import json
import threading

import pytest

from bujo_ocr import llm, server
from fixtures import make_page

TOKEN = "test-token-123"
OBSIDIAN = "app://obsidian.md"
CAPACITOR = "capacitor://localhost"
PAGE = llm.LlmPage(date=None, lines=[llm.LlmLine("•", "Brot", [], None, 0.9)], model="fake-model")


@pytest.fixture()
def service():
    calls = []

    def reader(image):
        calls.append(1)
        return PAGE

    httpd = server.make_server("127.0.0.1", 0, reader)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield httpd.server_address[1], calls
    httpd.shutdown()
    httpd.server_close()
    thread.join(timeout=5)


def call(port, method, path, body=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    try:
        conn.request(method, path, body=body, headers=headers or {})
        response = conn.getresponse()
        raw = response.read()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, json.loads(raw) if raw else None
    finally:
        conn.close()


def scan(port, auth=None, origin=None, body=None):
    png = body if body is not None else make_page(cream=True, grid=True).png
    headers = {"content-type": "image/png"}
    if auth is not None:
        headers["authorization"] = auth
    if origin:
        headers["origin"] = origin
    return call(port, "POST", "/ocr", png, headers)


def test_without_a_token_env_every_call_is_open(service, monkeypatch):
    monkeypatch.delenv("OCR_TOKEN", raising=False)
    port, _ = service
    assert scan(port)[0] == 200


def test_blank_token_env_counts_as_unset(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", "   ")
    port, _ = service
    assert scan(port)[0] == 200


@pytest.mark.parametrize("auth", [None, "", "Bearer", "Bearer wrong", f"Basic {TOKEN}", TOKEN, f"Bearer {TOKEN}x", "Bearer Ünï"])
def test_missing_or_wrong_token_is_401_before_the_reader_runs(service, monkeypatch, auth):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, calls = service
    status, headers, body = scan(port, auth)
    assert status == 401
    assert body == {"error": "unauthorized"}
    assert "bearer" in headers.get("www-authenticate", "").lower()
    assert calls == []


def test_401_comes_before_body_validation(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, _ = service
    status, _, _ = call(port, "POST", "/ocr", b"x", {"content-type": "text/plain"})
    assert status == 401


def test_unknown_path_without_token_is_401_not_404(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, _ = service
    assert call(port, "GET", "/nope")[0] == 401
    assert call(port, "POST", "/nope", b"x", {"content-type": "image/png"})[0] == 401


def test_right_token_reads_the_page(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, calls = service
    assert scan(port, f"Bearer {TOKEN}")[0] == 200
    assert calls == [1]


def test_healthz_needs_no_token(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, _ = service
    status, _, body = call(port, "GET", "/healthz")
    assert (status, body) == (200, {"ok": True})


@pytest.mark.parametrize("origin", [OBSIDIAN, CAPACITOR])
def test_default_origins_get_cors_headers(service, monkeypatch, origin):
    monkeypatch.delenv("OCR_CORS_ORIGINS", raising=False)
    port, _ = service
    status, headers, _ = scan(port, origin=origin)
    assert status == 200
    assert headers["access-control-allow-origin"] == origin
    assert "origin" in headers["vary"].lower()


def test_other_origins_get_no_cors_headers_and_never_a_wildcard(service, monkeypatch):
    monkeypatch.delenv("OCR_CORS_ORIGINS", raising=False)
    port, _ = service
    _, headers, _ = scan(port, origin="https://evil.example")
    assert "access-control-allow-origin" not in headers
    _, headers, _ = scan(port)
    assert "access-control-allow-origin" not in headers


def test_cors_origins_env_replaces_the_defaults(service, monkeypatch):
    monkeypatch.setenv("OCR_CORS_ORIGINS", "https://a.example, https://b.example")
    port, _ = service
    assert scan(port, origin="https://b.example")[1]["access-control-allow-origin"] == "https://b.example"
    assert "access-control-allow-origin" not in scan(port, origin=OBSIDIAN)[1]


def test_blank_cors_env_keeps_the_defaults(service, monkeypatch):
    monkeypatch.setenv("OCR_CORS_ORIGINS", "")
    port, _ = service
    assert scan(port, origin=OBSIDIAN)[1]["access-control-allow-origin"] == OBSIDIAN


def test_star_in_the_env_is_not_a_wildcard(service, monkeypatch):
    monkeypatch.setenv("OCR_CORS_ORIGINS", "*")
    port, _ = service
    assert "access-control-allow-origin" not in scan(port, origin="https://a.example")[1]


def test_preflight_needs_no_token_and_allows_the_headers(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, calls = service
    status, headers, _ = call(port, "OPTIONS", "/ocr", None, {
        "origin": OBSIDIAN,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization, content-type",
    })
    assert status in (200, 204)
    assert headers["access-control-allow-origin"] == OBSIDIAN
    assert "POST" in headers["access-control-allow-methods"]
    allowed = headers["access-control-allow-headers"].lower()
    assert "authorization" in allowed and "content-type" in allowed
    assert calls == []


def test_preflight_from_a_foreign_origin_gets_no_allow_origin(service, monkeypatch):
    monkeypatch.delenv("OCR_CORS_ORIGINS", raising=False)
    port, _ = service
    _, headers, _ = call(port, "OPTIONS", "/ocr", None, {"origin": "https://evil.example", "access-control-request-method": "POST"})
    assert "access-control-allow-origin" not in headers


def test_error_responses_carry_cors_headers(service, monkeypatch):
    monkeypatch.setenv("OCR_TOKEN", TOKEN)
    port, _ = service
    assert scan(port, "Bearer wrong", origin=OBSIDIAN)[1]["access-control-allow-origin"] == OBSIDIAN
    assert scan(port, f"Bearer {TOKEN}", origin=CAPACITOR, body=b"not an image")[1]["access-control-allow-origin"] == CAPACITOR
    status, headers, _ = call(port, "POST", "/ocr", b"x", {"content-type": "text/plain", "origin": OBSIDIAN, "authorization": f"Bearer {TOKEN}"})
    assert status == 415 and headers["access-control-allow-origin"] == OBSIDIAN
    _, headers, _ = call(port, "GET", "/nope", None, {"origin": OBSIDIAN, "authorization": f"Bearer {TOKEN}"})
    assert headers["access-control-allow-origin"] == OBSIDIAN
