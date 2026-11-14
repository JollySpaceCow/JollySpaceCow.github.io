#!/usr/bin/env python3
"""
Simple local development server supporting clean URLs.
Automatically serves 'page.html' when '/page' is requested.
"""
import http.server
import os
import sys

class CleanURLHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        translated = self.translate_path(self.path)
        # If path does not exist, try appending .html
        if not os.path.exists(translated) and os.path.exists(translated + '.html'):
            self.path += '.html'
        super().do_GET()

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
    server_address = ('', port)
    
    try:
        httpd = http.server.HTTPServer(server_address, CleanURLHandler)
        print(f"🚀 Serving with clean URLs at http://localhost:{port}/")
        print("Press Ctrl+C to stop.")
        httpd.serve_forever()
    except OSError as err:
        if err.errno == 48: # Address already in use
            print(f"⚠️ Port {port} is already in use. Stop your existing server or specify another port:")
            print(f"   python3 serve.py 8081")
        else:
            raise err
