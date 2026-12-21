"""For the tests: serves the page, and photographs the simulator when asked.
Usage: host.py <simulator id> <page folder> <screenshot folder>"""
import http.server, subprocess, sys, urllib.parse

sim, page, shots = sys.argv[1:]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a):
        super().__init__(*a, directory=page)

    def do_POST(self):
        name = urllib.parse.unquote(self.path.strip("/")).replace("/", "-")
        try:
            subprocess.run(["xcrun", "simctl", "io", sim, "screenshot", "--type=jpeg", f"{shots}/{name}.jpg"], timeout=30)
        except subprocess.TimeoutExpired:
            pass
        self.send_response(200)
        self.end_headers()

    def log_message(self, *a):
        pass


http.server.ThreadingHTTPServer(("127.0.0.1", 8123), Handler).serve_forever()
