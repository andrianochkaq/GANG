"""A stand-in for the LLM provider, used only by the end-to-end stack.

It speaks the part of the OpenAI API that backend/core/ai uses and answers
every call with a recorded answer from ``fixtures/``, so the tests need no
network, no key and give the same result every time:

- ``POST /v1/chat/completions`` with an image: the receipt answer;
- ``POST /v1/chat/completions`` without one: the AI Chef answer;
- ``POST /v1/images/generations``: a 1 x 1 picture.
"""

import base64
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"
PORT = 8080
TINY_PNG_BASE64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=="
)


def load_fixture(name):
    """Return the recorded answer ``fixtures/<name>.json`` as text."""
    return (FIXTURES_DIR / f"{name}.json").read_text(encoding="utf-8")


def has_image(messages):
    """Tell whether any message carries an image (a list of content parts)."""
    return any(isinstance(message.get("content"), list) for message in messages)


def build_chat_answer(body):
    """Return the chat completion for a request: receipt or chef answer."""
    name = "receipt_lines" if has_image(body.get("messages", [])) else "chef_reply"
    sys.stdout.write(f"mock-ai: answering with the {name} fixture\n")
    sys.stdout.flush()
    return {
        "choices": [{"message": {"role": "assistant", "content": load_fixture(name)}}],
        "usage": {"prompt_tokens": 1, "completion_tokens": 1},
    }


class MockAiHandler(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 (name fixed by BaseHTTPRequestHandler)
        if self.path == "/health":
            self._send_json(200, {"status": "ok"})
        else:
            self._send_json(404, {"error": "not found"})

    def do_POST(self):  # noqa: N802 (name fixed by BaseHTTPRequestHandler)
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        if self.path == "/v1/chat/completions":
            self._send_json(200, build_chat_answer(body))
        elif self.path == "/v1/images/generations":
            self._send_json(200, {"data": [{"b64_json": TINY_PNG_BASE64}]})
        else:
            self._send_json(404, {"error": "not found"})

    def log_message(self, format_, *args):
        sys.stdout.write(f"mock-ai: {self.address_string()} {format_ % args}\n")
        sys.stdout.flush()

    def _send_json(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def run_server():
    ThreadingHTTPServer(("0.0.0.0", PORT), MockAiHandler).serve_forever()


if __name__ == "__main__":
    run_server()
