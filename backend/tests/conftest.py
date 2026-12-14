import sys
import socket
import asyncio
import selectors

# On Windows in restricted sandbox environments where outbound 127.0.0.1 TCP connect
# is blocked by container firewall policies, Python's asyncio self-pipe (which uses
# socket._fallback_socketpair) blocks indefinitely in lsock.accept().
# This standard fixture configures WindowsSelectorEventLoopPolicy with a non-blocking
# self-pipe and capped selector timeout so TestClient runs reliably and fast.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    class _DummyWriteSocket:
        def fileno(self):
            return -1

        def send(self, data):
            pass

        def close(self):
            pass

        def setblocking(self, b):
            pass

    _orig_select = selectors.SelectSelector.select

    def _capped_select(self, timeout=None):
        if timeout is None or timeout > 0.01:
            timeout = 0.01
        return _orig_select(self, timeout)

    selectors.SelectSelector.select = _capped_select

    import asyncio.selector_events

    def _safe_make_self_pipe(self):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        s.listen(1)
        s.setblocking(False)
        self._ssock = s
        self._csock = _DummyWriteSocket()
        self._internal_fds += 1
        self._add_reader(self._ssock.fileno(), self._read_from_self)

    def _safe_close_self_pipe(self):
        try:
            self._remove_reader(self._ssock.fileno())
            self._ssock.close()
        except Exception:
            pass
        self._ssock = None
        self._csock = None
        self._internal_fds -= 1

    asyncio.selector_events.BaseSelectorEventLoop._make_self_pipe = _safe_make_self_pipe
    asyncio.selector_events.BaseSelectorEventLoop._close_self_pipe = _safe_close_self_pipe
