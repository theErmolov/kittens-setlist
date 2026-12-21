#!/usr/bin/env python3
"""
Kittens print agent: prints the label jobs confirmed in the admin UI on the Brother PT-P300BT next to this Mac.

It only moves bytes. The server renders every label and stores each strip as the exact printer raster; the agent polls
for confirmed jobs, sends those bytes to the printer through the upstream PT-P300BT driver (native macOS Bluetooth) and
reports each strip's outcome. It starts every request itself: nothing connects to the Mac.

  ./kittens-print pair      connect this Mac to the app (an admin types the code it shows)
  ./kittens-print devices   list paired Bluetooth devices
  ./kittens-print check     connect to the printer and show its status, without printing
  ./kittens-print run       print confirmed jobs until Ctrl-C (--dry-run DIR saves them instead)

See docs/printing.md.
"""
import argparse
import base64
import hashlib
import json
import logging
import logging.handlers
import os
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
UPSTREAM = HERE / '.upstream'
CONFIG = Path(os.environ.get('KITTENS_PRINT_CONFIG', Path.home() / '.config' / 'kittens-print-agent' / 'config.json'))
LOG_FILE = Path(os.environ.get('KITTENS_PRINT_LOG', Path.home() / 'Library' / 'Logs' / 'kittens-print-agent.log'))
DEFAULT_API = 'https://bw1e6cey18.execute-api.eu-central-1.amazonaws.com/prod'
DEFAULT_PRINTER = 'PT-P300'

POLL_S = 3
HEARTBEAT_S = 15
LINE_BYTES = 16          # one raster line = 128 head dots
PRINT_DOTS = 64          # printable band on 12 mm tape: head dots 32…95
PRINT_OFFSET = 32
TAPE_MM = 12

log = logging.getLogger('kittens-print')


# ─── Backend API ─────────────────────────────────────────────────────────────

class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(f'HTTP {status}: {message}')
        self.status = status


class Api:
    def __init__(self, base, token=None, timeout=30):
        self.base = base.rstrip('/')
        self.token = token
        self.timeout = timeout

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header('Content-Type', 'application/json')
        req.add_header('Accept-Encoding', 'identity')
        if self.token:
            req.add_header('Authorization', f'Bearer {self.token}')
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                raw = res.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            try:
                message = json.loads(e.read()).get('error', e.reason)
            except Exception:
                message = e.reason
            raise ApiError(e.code, message) from None


def is_network_error(e):
    return isinstance(e, (urllib.error.URLError, TimeoutError, ConnectionError, socket.timeout)) or \
        (isinstance(e, ApiError) and (e.status >= 500 or e.status == 429))


def deliver(fn, what, give_up_s=600, sleep=time.sleep):
    """Calls fn until it gets through: reports are idempotent, so repeating one is safe. Client errors are not retried."""
    deadline = time.monotonic() + give_up_s
    delay = 1
    while True:
        try:
            return fn()
        except Exception as e:  # noqa: BLE001 — classified below
            if not is_network_error(e) or time.monotonic() > deadline:
                raise
            log.warning('%s: %s — retrying in %ss', what, e, delay)
            sleep(delay)
            delay = min(delay * 2, 30)


# ─── Printer ─────────────────────────────────────────────────────────────────

class PrinterError(Exception):
    """`code` is one of the server's error codes; `sent` says whether data may have reached the printer."""

    def __init__(self, code, message, sent=False):
        super().__init__(message)
        self.code = code
        self.sent = sent


def load_upstream():
    """The upstream driver lives in .upstream (cloned by setup.sh at a pinned commit), not in this repository."""
    if not (UPSTREAM / 'labelmaker.py').exists():
        raise PrinterError('printer_unreachable', 'The printer driver is not installed: run print-agent/setup.sh')
    for p in (UPSTREAM / 'native', UPSTREAM):
        if str(p) not in sys.path:
            sys.path.insert(0, str(p))
    import labelmaker, labelmaker_encode, ptcbp, ptstatus, btcommon  # noqa: E401
    return labelmaker, labelmaker_encode, ptcbp, ptstatus, btcommon


class BrotherPrinter:
    """One Bluetooth connection to the PT-P300BT, used for one job and released afterwards."""

    def __init__(self, address):
        self.address = address
        self.ser = None

    def __enter__(self):
        self.lm, self.enc, self.ptcbp, self.ptstatus, bt = load_upstream()
        try:
            # A name substring ("PT-P300") or a Bluetooth address, resolved against the Mac's paired devices.
            self.ser = bt.BTSerial(name=self.address, timeout=3)
        except Exception as e:  # noqa: BLE001 — any failure to connect means nothing was sent
            raise PrinterError('printer_unreachable', f'Cannot connect to {self.address}: {e}') from e
        return self

    def __exit__(self, *exc):
        if self.ser is not None:
            try:
                self.lm.reset_printer(self.ser)
            except Exception:  # noqa: BLE001
                pass
            try:
                self.ser.close()
            except Exception:  # noqa: BLE001
                pass
            self.ser = None

    def status(self):
        """Upstream's status query, with its retries for a half-open link."""
        for _ in range(6):
            self.lm.reset_printer(self.ser)
            reset = getattr(self.ser, 'reset_input_buffer', None)
            if reset:
                reset()
            self.ser.write(self.ptcbp.serialize_control('get_status'))
            resp = self.ser.read(32)
            if len(resp) == 32:
                return self.ptstatus.unpack_status(resp)
        raise PrinterError('printer_unreachable', 'The printer does not answer status queries')

    def check_ready(self):
        st = self.status()
        if st.err:
            raise PrinterError('printer_not_ready', self.ptstatus.describe_flag(st.err, self.ptstatus.ERR_FLAGS))
        if st.phase_type != 0 or st.phase != 0:
            raise PrinterError('printer_not_ready', 'The printer is busy')
        if st.tape_width != TAPE_MM:
            raise PrinterError('printer_not_ready', f'{st.tape_width} mm tape is loaded; the labels are made for {TAPE_MM} mm')
        return st

    def describe(self):
        st = self.status()
        errors = self.ptstatus.describe_flag(st.err, self.ptstatus.ERR_FLAGS) if st.err else 'none'
        return f'tape {st.tape_width} mm, errors: {errors}'

    def print_raster(self, data, chain):
        """Sends one strip exactly as given (16 bytes per raster line). `chain`: no feed afterwards, the next strip follows."""
        st = self.check_ready()
        lines = len(data) // LINE_BYTES
        try:
            self.lm.configure_printer(self.ser, lines, (st.tape_type, st.tape_width, st.tape_length),
                                      compress=True, chaining=chain, auto_cut=False, end_margin=0)
            for chunk in self.enc.encode_raster_transfer(data):
                self.ser.write(chunk)
            self.ser.write(self.ptcbp.serialize_control('print'))
            self.lm.wait_for_print_completion(self.ser)
        except Exception as e:  # noqa: BLE001 — the tape may have moved: the outcome is unknown
            raise PrinterError('print_failed', str(e) or type(e).__name__, sent=True) from e


class SubprocessPrinter:
    """
    The printer in a short-lived child process, one per job. macOS only fully releases an IOBluetooth RFCOMM channel when the
    process that opened it exits: a long-running agent that opened the printer once could not open it again (RFCOMM open
    failed) until restarted. The child holds the connection for the job's strips and exits afterwards.
    Protocol: JSON lines. The child answers the opening with {"ok": true} or {"error": …}; each {"raster", "chain"} request
    gets {"ok": true} once printed, or {"error": {"code", "message", "sent"}}.
    """

    def __init__(self, address, command=None, timeout=180):
        self.address = address
        self.command = command or [sys.executable, str(Path(__file__).resolve()), '--printer', address, '_worker']
        self.timeout = timeout
        self.proc = None

    def _reply(self, sent_on_eof):
        line = self.proc.stdout.readline()
        if not line:
            code = self.proc.wait(timeout=10)
            raise PrinterError('print_failed' if sent_on_eof else 'printer_unreachable', f'The printer process exited ({code})', sent=sent_on_eof)
        reply = json.loads(line)
        if 'error' in reply:
            e = reply['error']
            raise PrinterError(e.get('code', 'print_failed'), e.get('message', ''), sent=bool(e.get('sent')))
        return reply

    def __enter__(self):
        self.proc = subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
        try:
            self._reply(sent_on_eof=False)
        except BaseException:
            self.__exit__()
            raise
        return self

    def print_raster(self, data, chain):
        try:
            self.proc.stdin.write(json.dumps({'raster': base64.b64encode(data).decode(), 'chain': chain}) + '\n')
            self.proc.stdin.flush()
        except (BrokenPipeError, OSError) as e:
            raise PrinterError('printer_unreachable', f'The printer process is gone: {e}') from e
        self._reply(sent_on_eof=True)

    def __exit__(self, *exc):
        if self.proc is None:
            return
        try:
            self.proc.stdin.close()
        except OSError:
            pass
        try:
            self.proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        self.proc = None


def cmd_worker(args):
    """The child side of SubprocessPrinter: one Bluetooth connection, strips from stdin, results to stdout."""
    proto = os.fdopen(os.dup(1), 'w', buffering=1)
    sys.stdout = sys.stderr  # the driver prints status registers; keep them out of the protocol
    send = lambda obj: proto.write(json.dumps(obj) + '\n')  # noqa: E731
    printer = BrotherPrinter(args.printer or DEFAULT_PRINTER)
    try:
        printer.__enter__()
    except PrinterError as e:
        send({'error': {'code': e.code, 'message': str(e), 'sent': False}})
        return 1
    try:
        send({'ok': True})
        for line in sys.stdin:
            req = json.loads(line)
            try:
                printer.print_raster(base64.b64decode(req['raster']), chain=bool(req.get('chain')))
                send({'ok': True})
            except PrinterError as e:
                send({'error': {'code': e.code, 'message': str(e), 'sent': e.sent}})
                return 1
        return 0
    finally:
        printer.__exit__()


class DryRunPrinter:
    """Writes each strip to a folder instead of printing: the raw raster (.bin) and a viewable bitmap (.pbm)."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self.count = 0

    def __enter__(self):
        self.folder.mkdir(parents=True, exist_ok=True)
        return self

    def __exit__(self, *exc):
        pass

    def describe(self):
        return f'dry run into {self.folder}'

    def print_raster(self, data, chain):
        self.count += 1
        stem = self.folder / f'strip-{time.strftime("%Y%m%d-%H%M%S")}-{self.count:03d}'
        stem.with_suffix('.bin').write_bytes(data)
        stem.with_suffix('.pbm').write_bytes(raster_to_pbm(data))
        log.info('saved %s.pbm (%d dots long%s)', stem, len(data) // LINE_BYTES, ', chained' if chain else '')


def raster_to_pbm(data):
    """The printable band as a binary PBM, one pixel per dot (1 = ink), for looking at a dry run."""
    lines = len(data) // LINE_BYTES
    row_bytes = (lines + 7) // 8
    out = bytearray(f'P4\n{lines} {PRINT_DOTS}\n'.encode())
    for y in range(PRINT_DOTS):
        dot = PRINT_OFFSET + y
        row = bytearray(row_bytes)
        for x in range(lines):
            if data[x * LINE_BYTES + (dot >> 3)] & (0x80 >> (dot & 7)):
                row[x >> 3] |= 0x80 >> (x & 7)
        out += row
    return bytes(out)


# ─── Jobs ────────────────────────────────────────────────────────────────────

class Heartbeat:
    """Keeps the job's lease alive while a strip prints (printing can take longer than the lease)."""

    def __init__(self, api, job_id, interval=HEARTBEAT_S):
        self.api, self.job_id, self.interval = api, job_id, interval
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self._run, daemon=True)

    def _run(self):
        while not self.stop.wait(self.interval):
            try:
                self.api.call('POST', '/print/agent/heartbeat', {'state': 'printing', 'jobId': self.job_id})
            except Exception as e:  # noqa: BLE001 — a missed beat is fine; the next one may get through
                log.warning('heartbeat: %s', e)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *exc):
        self.stop.set()


def process_job(api, open_printer, claim, sleep=time.sleep, heartbeat_s=HEARTBEAT_S):
    """Prints one claimed job strip by strip, reporting each step. Returns the job's final status from the server."""
    job = claim['job']
    job_id = job['id']
    strips = sorted(claim.get('strips') or [], key=lambda s: s['index'])
    log.info('job %s: %d strip(s), labels %s', job_id[:8], len(strips), ', '.join(i['id'] for i in job['items']))

    def report(index, status):
        deliver(lambda: api.call('POST', f'/print/agent/jobs/{job_id}/strips/{index}', {'status': status}),
                f'report strip {index} {status}', sleep=sleep)

    def finish(error=None, detail=None):
        body = {} if error is None else {'error': error, 'detail': (detail or '')[:500]}
        result = deliver(lambda: api.call('POST', f'/print/agent/jobs/{job_id}/finish', body), 'finish job', sleep=sleep)
        status = (result or {}).get('status')
        log.info('job %s: %s%s', job_id[:8], status, f' ({error}: {detail})' if error else '')
        return status

    current = None
    with Heartbeat(api, job_id, heartbeat_s):
        try:
            with open_printer() as printer:
                for n, strip in enumerate(strips):
                    data = base64.b64decode(strip['raster'])
                    if len(data) != strip['lines'] * LINE_BYTES or not data:
                        report(strip['index'], 'FAILED')
                        return finish('print_failed', f'strip {strip["index"]}: raster is {len(data)} bytes, expected {strip["lines"] * LINE_BYTES}')
                    # Mark the strip before any byte goes out: if we die after this, the server knows it may be on the tape.
                    report(strip['index'], 'PRINTING')
                    current = strip['index']
                    try:
                        printer.print_raster(data, chain=n < len(strips) - 1)
                    except PrinterError as e:
                        report(strip['index'], 'UNKNOWN' if e.sent else 'FAILED')
                        current = None
                        return finish(e.code, str(e))
                    report(strip['index'], 'COMPLETED')
                    current = None
                    log.info('job %s: strip %d printed (%s)', job_id[:8], strip['index'], ', '.join(strip.get('codes') or []))
            return finish()
        except PrinterError as e:
            return finish(e.code, str(e))
        except KeyboardInterrupt:
            # Stopped by hand mid-job: a strip on its way may or may not be on the tape.
            if current is not None:
                report(current, 'UNKNOWN')
            finish('interrupted', 'The agent was stopped')
            raise


def run(api, open_printer, describe, once=False, sleep=time.sleep):
    log.info('print agent started (%s), polling %s', describe, api.base)
    delay = POLL_S
    while True:
        try:
            claim = api.call('POST', '/print/agent/claim', {})
            delay = POLL_S
        except ApiError as e:
            if e.status == 401:
                log.error('This agent is not connected (or was disconnected in the admin page): run ./kittens-print pair')
                return 2
            if e.status == 403:
                log.info('Waiting for an admin to approve this agent…')
                sleep(10)
                continue
            if not is_network_error(e):
                raise
            log.warning('claim: %s', e)
            claim, delay = None, min(delay * 2, 60)
        except Exception as e:  # noqa: BLE001
            if not is_network_error(e):
                raise
            log.warning('claim: %s', e)
            claim, delay = None, min(delay * 2, 60)
        if claim and claim.get('job'):
            process_job(api, open_printer, claim, sleep=sleep)
            if once:
                return 0
            continue
        if once:
            return 0
        sleep(delay)


# ─── Commands ────────────────────────────────────────────────────────────────

def load_config():
    try:
        return json.loads(CONFIG.read_text())
    except FileNotFoundError:
        return {}


def save_config(config):
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    tmp = CONFIG.with_suffix('.tmp')
    tmp.write_text(json.dumps(config, indent=2))
    os.chmod(tmp, 0o600)  # the token is a credential
    tmp.replace(CONFIG)


def cmd_pair(args):
    config = load_config()
    api_base = args.api or config.get('api') or DEFAULT_API
    token = secrets.token_urlsafe(32)
    name = args.name or socket.gethostname().split('.')[0]
    api = Api(api_base)
    res = api.call('POST', '/print/agent/pair', {'name': name, 'tokenHash': hashlib.sha256(token.encode()).hexdigest()})
    print(f'\n  Code: {res["code"]}\n\n  Enter it in the app: Admin → Printing → "Code from the agent". It expires in 15 minutes.\n')
    authed = Api(api_base, token)
    deadline = time.monotonic() + 15 * 60
    while time.monotonic() < deadline:
        time.sleep(3)
        try:
            if authed.call('GET', '/print/agent/me')['status'] == 'approved':
                save_config({**config, 'api': api_base, 'token': token, 'printer': config.get('printer') or args.printer or DEFAULT_PRINTER, 'name': name})
                print(f'Connected as "{name}". Saved to {CONFIG}. Start printing with: ./kittens-print run')
                return 0
        except Exception as e:  # noqa: BLE001
            if not is_network_error(e):
                raise
    print('The code expired. Run pair again.', file=sys.stderr)
    return 1


def cmd_devices(_args):
    *_, bt = load_upstream()
    devices = bt.list_devices()
    if not devices:
        print('No paired Bluetooth devices. Pair the printer in System Settings → Bluetooth first.')
    for name, address, channel in devices:
        print(f'{name}\t{address}\tRFCOMM channel {channel}')
    return 0


def printer_from(args, config):
    if getattr(args, 'dry_run', None):
        return lambda: DryRunPrinter(args.dry_run), f'dry run into {args.dry_run}'
    address = args.printer or config.get('printer') or DEFAULT_PRINTER
    return lambda: SubprocessPrinter(address), f'printer {address}'


def cmd_check(args):
    config = load_config()
    if getattr(args, 'dry_run', None):
        open_printer, what = printer_from(args, config)
    else:  # a one-shot process: talk to the printer directly
        address = args.printer or config.get('printer') or DEFAULT_PRINTER
        open_printer, what = (lambda: BrotherPrinter(address)), f'printer {address}'
    with open_printer() as printer:
        print(f'{what}: {printer.describe()}')
    return 0


def cmd_run(args):
    config = load_config()
    if not config.get('token'):
        print('Not connected yet: run ./kittens-print pair first.', file=sys.stderr)
        return 2
    open_printer, what = printer_from(args, config)
    try:
        return run(Api(args.api or config.get('api') or DEFAULT_API, config['token']), open_printer, what, once=args.once)
    except KeyboardInterrupt:
        log.info('stopped')
        return 0


def setup_logging(verbose):
    logging.basicConfig(level=logging.DEBUG if verbose else logging.INFO, format='%(asctime)s %(levelname)s %(message)s', datefmt='%H:%M:%S')
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        handler = logging.handlers.RotatingFileHandler(LOG_FILE, maxBytes=1_000_000, backupCount=3)
        handler.setFormatter(logging.Formatter('%(asctime)s %(levelname)s %(message)s'))
        logging.getLogger().addHandler(handler)
    except OSError:
        pass


def main(argv=None):
    p = argparse.ArgumentParser(prog='kittens-print', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--api', help=f'API base URL (default: saved, else {DEFAULT_API})')
    p.add_argument('--printer', help=f'paired printer name substring or Bluetooth address (default: saved, else {DEFAULT_PRINTER})')
    p.add_argument('-v', '--verbose', action='store_true')
    sub = p.add_subparsers(dest='command', required=True)
    pair = sub.add_parser('pair', help='connect this Mac to the app')
    pair.add_argument('--name', help='how the agent is called in the app (default: this Mac\'s name)')
    sub.add_parser('devices', help='list paired Bluetooth devices')
    sub.add_parser('_worker', help=argparse.SUPPRESS)
    check = sub.add_parser('check', help='connect to the printer and show its status')
    check.add_argument('--dry-run', metavar='DIR', help=argparse.SUPPRESS)
    run_p = sub.add_parser('run', help='print confirmed jobs until Ctrl-C')
    run_p.add_argument('--dry-run', metavar='DIR', help='save strips to DIR instead of printing')
    run_p.add_argument('--once', action='store_true', help='handle at most one job, then exit')
    args = p.parse_args(argv)
    setup_logging(args.verbose)
    handlers = {'pair': cmd_pair, 'devices': cmd_devices, 'check': cmd_check, 'run': cmd_run, '_worker': cmd_worker}
    try:
        return handlers[args.command](args)
    except PrinterError as e:
        log.error('%s', e)
        return 1


if __name__ == '__main__':
    sys.exit(main())
