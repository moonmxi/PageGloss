"""Serve synthetic streaming responses until the isolated test ends."""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

profile = Path(sys.argv[1])
requests = []


class Mock(BaseHTTPRequestHandler):
    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.path == "/v1/chat/completions"
        assert self.headers.get("Authorization") == "Bearer fixture-local"
        assert payload.get("thinking") == {"type": "disabled"} and payload.get("stream")
        doc = json.loads(payload["messages"][1]["content"])
        instruction = payload["messages"][0]["content"]
        expected = "AI Infra" if len(requests) < 4 else "优先使用经济学术语"
        assert expected in instruction
        requests.append(doc)
        (profile / "requests.json").write_text(json.dumps(requests, indent=2), "utf8")
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        words = {"effect": ["效", "应"], "income": ["收", "入"], "treatment": ["治", "疗"]}
        for part in words.get(doc["text"], ["每个 rank 发起异步 AllReduce，", "使通信与计算重叠。"]):
            packet = {"choices": [{"delta": {"content": part}, "finish_reason": None}]}
            try:
                self.wfile.write(("data: " + json.dumps(packet, ensure_ascii=False) + "\r\n\r\n").encode())
                self.wfile.flush()
            except ConnectionError:
                return
            time.sleep(.26)
        try:
            self.wfile.write(b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
        except ConnectionError:
            pass


with ThreadingHTTPServer(("127.0.0.1", 0), Mock) as server:
    server.timeout = .35
    (profile / "server.txt").write_text(f"http://127.0.0.1:{server.server_port}/v1", "utf8")
    limit = time.monotonic() + 90
    while time.monotonic() < limit and not (profile / "done.json").exists():
        server.handle_request()
