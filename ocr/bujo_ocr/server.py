"""Small HTTP service on the standard library.

  GET  /healthz  -> {"ok": true}
  POST /ocr      raw image body (image/jpeg, image/png, image/webp), up to 15 MB
                   -> {"lines": [{symbol, text, confidence, bbox:[x,y,w,h], engine, tags, time, indent}], "date", "kind", "period", "pageNumber", "width", "height", "ms"}

The image is decoded from memory and dropped after the answer. Nothing is written to disk.
A vision LLM reads the whole page (see llm.py, engine "llm:<model>"). It needs OCR_LLM_BASE and OCR_LLM_KEY.
It also names the page kind (daily, future, calendar, month-task), its period (YYYY or YYYY-MM) and the notebook
page number (pageNumber, integer or null). Line boxes are always [0, 0, 0, 0].
There is no other reader. When the LLM is not configured or fails, the answer is an error:
  503 {"error", "category": "not configured"}   502 {"error", "category": <LlmError category or "failed">}
  400 unreadable image, 411 / 413 / 415 as before.
Env: OCR_HOST (default 0.0.0.0; "::" listens on IPv6 and IPv4), OCR_PORT (default 8090).
  OCR_TOKEN         when set, every endpoint except GET /healthz needs `Authorization: Bearer <token>` (else 401)
  OCR_CORS_ORIGINS  comma separated browser origins allowed by CORS (default app://obsidian.md,capacitor://localhost)
"""
from __future__ import annotations

import hmac
import json
import logging
import os
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable

import numpy as np

from . import image as imaging, llm

log = logging.getLogger("bujo_ocr")

MAX_BYTES = 15 * 1024 * 1024
ALLOWED_TYPES = ("image/jpeg", "image/png", "image/webp")

DEFAULT_CORS_ORIGINS = ("app://obsidian.md", "capacitor://localhost")

ReadPage = Callable[[np.ndarray], llm.LlmPage]

_WORK = threading.Lock()
NO_BBOX = [0, 0, 0, 0]
NOT_CONFIGURED = "not configured"
FAILED = "failed"


class OcrFailure(Exception):
    """The page could not be read. `status` is the HTTP status, `category` a short reason safe to show."""

    def __init__(self, status: int, error: str, category: str) -> None:
        super().__init__(category)
        self.status, self.error, self.category = status, error, category


def _failure(category: str) -> OcrFailure:
    """The error answer for an LLM problem: 503 when it is not configured, else 502."""
    if category == NOT_CONFIGURED:
        return OcrFailure(503, "ocr reader is not configured", category)
    return OcrFailure(502, "ocr reader failed", category)


def _with_date_line(result: llm.LlmPage) -> list[llm.LlmLine]:
    """The LLM lines with the page date as a leading bullet-less line when the model put it only in `date`.
    The app finds the page date in such a line."""
    if not result.date or any(line.symbol == "none" and line.text == result.date for line in result.lines):
        return result.lines
    return [llm.LlmLine("none", result.date, [], None, 1.0), *result.lines]


def _llm_answer(image: np.ndarray, read_page: ReadPage) -> dict:
    """The whole-page LLM answer in the service's JSON shape."""
    result = read_page(image)
    engine = f"llm:{result.model}"
    lines = [
        {
            "symbol": line.symbol,
            "text": line.text,
            "confidence": round(float(line.confidence), 3),
            "bbox": NO_BBOX,
            "engine": engine,
            "tags": line.tags,
            "time": line.time,
            "indent": line.indent,
        }
        for line in _with_date_line(result)
    ]
    return {
        "lines": lines, "date": result.date, "kind": result.kind, "period": result.period,
        "pageNumber": result.page_number,
    }


def _read(image: np.ndarray, read_page: ReadPage | None) -> dict:
    """The LLM answer, or an OcrFailure when it is not configured or anything goes wrong. No fallback."""
    if read_page is None:
        if not llm.configured():
            log.warning("llm read failed: %s (model %s)", NOT_CONFIGURED, llm._env_settings().model)
            raise _failure(NOT_CONFIGURED)
        read_page = llm.read_page
    try:
        return _llm_answer(image, read_page)
    except llm.LlmError as error:  # already logged by the reader
        raise _failure(error.category) from None
    except Exception as error:
        log.warning("llm read failed: %s (model %s)", type(error).__name__, llm._env_settings().model)
        raise _failure(FAILED) from None


def run_ocr(data: bytes, read_page: ReadPage | None = None) -> dict:
    """Image bytes in, the JSON-ready result out. Raises image.ImageError for bytes that are not an image
    and OcrFailure when the LLM cannot read the page."""
    started = time.perf_counter()
    image = imaging.decode_image(data)
    height, width = image.shape[:2]
    answer = _read(image, read_page)
    return {**answer, "width": width, "height": height, "ms": round((time.perf_counter() - started) * 1000)}


def token_ok(header: str | None) -> bool:
    """Checks `Authorization: Bearer <token>` against OCR_TOKEN in constant time. Always true when OCR_TOKEN is unset.
    Read per request so an operator can change it without code changes."""
    expected = (os.environ.get("OCR_TOKEN") or "").strip()
    if not expected:
        return True
    scheme, _, given = (header or "").partition(" ")
    if scheme.lower() != "bearer":
        return False
    return hmac.compare_digest(given.strip().encode("utf-8"), expected.encode("utf-8"))


def cors_origins() -> set[str]:
    """Origins allowed to call the service from a browser: OCR_CORS_ORIGINS (comma separated) or the Obsidian mobile apps.
    A "*" entry is ignored: there is never a wildcard."""
    raw = (os.environ.get("OCR_CORS_ORIGINS") or "").strip()
    if not raw:
        return set(DEFAULT_CORS_ORIGINS)
    return {item.strip() for item in raw.split(",") if item.strip() and item.strip() != "*"}


def make_handler(read_page: ReadPage | None = None) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        server_version = "bujo-ocr"
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args) -> None:  # one quiet line per request, never the body
            log.info("%s %s", self.command, self.path.split("?")[0])

        def _cors_headers(self) -> None:
            """CORS headers for an allowed Origin. Never a wildcard. Added to every answer, errors too."""
            origin = self.headers.get("origin")
            self.send_header("vary", "Origin")
            if origin and origin in cors_origins():
                self.send_header("access-control-allow-origin", origin)

        def _send(self, status: int, body: dict | None, close: bool = False, extra: dict[str, str] | None = None) -> None:
            payload = b"" if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            if body is not None:
                self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(payload)))
            self.send_header("cache-control", "no-store")
            self._cors_headers()
            for name, value in (extra or {}).items():
                self.send_header(name, value)
            if close:
                self.send_header("connection", "close")
                self.close_connection = True
            self.end_headers()
            self.wfile.write(payload)

        def _authorized(self) -> bool:
            """True when auth is off or the bearer token is right. Otherwise answers 401 (before any body is read)."""
            if token_ok(self.headers.get("authorization")):
                return True
            self._send(401, {"error": "unauthorized"}, close=True, extra={"www-authenticate": "Bearer"})
            return False

        def do_OPTIONS(self) -> None:  # CORS preflight: no auth, the browser sends no credentials here
            self._send(204, None, extra={
                "access-control-allow-methods": "POST, GET, OPTIONS",
                "access-control-allow-headers": "Authorization, Content-Type",
                "access-control-max-age": "600",
            })

        def do_GET(self) -> None:
            if self.path.split("?")[0] == "/healthz":
                self._send(200, {"ok": True})
            elif self._authorized():
                self._send(404, {"error": "not found"})

        def do_POST(self) -> None:
            if not self._authorized():
                return
            if self.path.split("?")[0] != "/ocr":
                self._send(404, {"error": "not found"}, close=True)
                return
            content_type = (self.headers.get("content-type") or "").split(";")[0].strip().lower()
            if content_type not in ALLOWED_TYPES:
                self._send(415, {"error": "content-type must be image/jpeg, image/png or image/webp"}, close=True)
                return
            raw_length = self.headers.get("content-length")
            if raw_length is None or not raw_length.isdigit():
                self._send(411, {"error": "content-length is required"}, close=True)
                return
            length = int(raw_length)
            if length > MAX_BYTES:
                # The body is not read. The connection is closed after the answer.
                self._send(413, {"error": "image too large (at most 15 MB)"}, close=True)
                return
            if length == 0:
                self._send(400, {"error": "empty body"}, close=True)
                return
            data = self.rfile.read(length)
            if len(data) != length:
                self._send(400, {"error": "incomplete body"}, close=True)
                return
            try:
                with _WORK:  # one page at a time keeps gateway load and memory low
                    result = run_ocr(data, read_page)
            except imaging.ImageError:
                self._send(400, {"error": "not a readable image"})
                return
            except OcrFailure as failure:
                self._send(failure.status, {"error": failure.error, "category": failure.category})
                return
            except Exception:
                log.exception("ocr failed")
                self._send(500, {"error": "ocr failed"})
                return
            finally:
                del data
            self._send(200, result)

    return Handler


class _DualStackServer(ThreadingHTTPServer):
    """IPv6 listener that also takes IPv4 (for "::", which Railway private networking needs)."""

    address_family = socket.AF_INET6

    def server_bind(self) -> None:
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


def make_server(host: str, port: int, read_page: ReadPage | None = None) -> ThreadingHTTPServer:
    server_class = _DualStackServer if ":" in host else ThreadingHTTPServer
    server = server_class((host, port), make_handler(read_page))
    server.daemon_threads = True
    return server


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    host = os.environ.get("OCR_HOST", "0.0.0.0")
    port = int(os.environ.get("OCR_PORT", "8090"))
    server = make_server(host, port)
    log.info("bujo-ocr listening on %s:%s", host, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
