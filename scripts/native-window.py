"""Native window regression probe. Operates only on an explicit app PID."""
import argparse
import ctypes
from ctypes import wintypes
import json
import time

parser = argparse.ArgumentParser()
parser.add_argument("pid", type=int)
parser.add_argument("action", choices=["status", "close", "system-close"])
args = parser.parse_args()
user32 = ctypes.WinDLL("user32", use_last_error=True)
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.SendMessageTimeoutW.argtypes = [
    wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
    wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t),
]
user32.SendMessageTimeoutW.restype = wintypes.LPARAM
user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
windows = []

@callback_type
def visit(hwnd, unused):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if pid.value == args.pid:
        title = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(hwnd, title, len(title))
        if title.value in ("Focus Tracker", "Focus Tracker Stress Test"):
            windows.append(hwnd)
    return True

user32.EnumWindows(visit, 0)
if len(windows) != 1:
    raise RuntimeError(f"Expected one main window for PID {args.pid}; found {len(windows)}")
window = windows[0]
if args.action != "status":
    message, command = (0x0010, 0) if args.action == "close" else (0x0112, 0xF060)
    if not user32.PostMessageW(window, message, command, 0):
        raise ctypes.WinError(ctypes.get_last_error())
    # Wait for the real message queue, not a mocked frontend close callback.
    for _ in range(30):
        if not user32.IsWindowVisible(window):
            break
        time.sleep(0.1)
result = ctypes.c_size_t()
print(json.dumps({
    "pid": args.pid,
    "action": args.action,
    "visible": bool(user32.IsWindowVisible(window)),
    "responsive": bool(user32.SendMessageTimeoutW(window, 0, 0, 0, 2, 1000, ctypes.byref(result))),
}))
