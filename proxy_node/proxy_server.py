import os
import select
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx

NODE_NAME = os.environ.get("PROXY_NODE_NAME", "proxy-node")


class ForwardProxyHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/health":
            body = f'{{"status":"ok","node":"{NODE_NAME}"}}'.encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if not self.path.startswith(("http://", "https://")):
            self.send_error(400, "Expected absolute HTTP URL")
            return

        try:
            with httpx.Client(follow_redirects=False, timeout=15.0) as client:
                upstream = client.get(self.path)
            self.send_response(upstream.status_code)
            for key, value in upstream.headers.items():
                if key.lower() in {"content-type", "location", "cache-control"}:
                    self.send_header(key, value)
            self.send_header("X-Proxy-Node", NODE_NAME)
            self.send_header("Content-Length", str(len(upstream.content)))
            self.end_headers()
            self.wfile.write(upstream.content)
        except Exception as exc:
            self.send_error(502, f"Proxy upstream error: {exc}")

    def do_CONNECT(self) -> None:
        host, _, port_str = self.path.partition(":")
        port = int(port_str) if port_str.isdigit() else 443
        try:
            upstream = socket.create_connection((host, port), timeout=10.0)
        except Exception as exc:
            self.send_error(502, f"CONNECT tunnel failed: {exc}")
            return

        self.send_response(200, "Connection Established")
        self.send_header("X-Proxy-Node", NODE_NAME)
        self.end_headers()

        sockets = [self.connection, upstream]
        try:
            while True:
                readable, _, _ = select.select(sockets, [], [], 15.0)
                if not readable:
                    break
                for sock in readable:
                    data = sock.recv(65536)
                    if not data:
                        return
                    target = upstream if sock is self.connection else self.connection
                    target.sendall(data)
        finally:
            upstream.close()

    def log_message(self, format: str, *args) -> None:
        return


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", 8888), ForwardProxyHandler)
    print(f"{NODE_NAME} listening on :8888", flush=True)
    server.serve_forever()
