"""Print agent tests with a fake API and a fake printer (no Bluetooth, no network): python3 -m unittest discover print-agent"""
import base64
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent  # noqa: E402


def strip(index, lines=3, fill=0):
    return {'index': index, 'lines': lines, 'codes': [f'XL-00{index + 1}'], 'raster': base64.b64encode(bytes([fill]) * lines * agent.LINE_BYTES).decode()}


def claim(*strips):
    return {'job': {'id': 'job-1', 'items': [{'id': s['codes'][0]} for s in strips]}, 'strips': list(strips)}


class FakeApi:
    def __init__(self, fail_times=0):
        self.calls = []
        self.fail_times = fail_times
        self.base = 'fake'

    def call(self, method, path, body=None):
        if path.endswith('/heartbeat'):
            return {'ok': True}
        if self.fail_times:
            self.fail_times -= 1
            raise urllib.error.URLError('offline')
        self.calls.append((path, body))
        if path.endswith('/finish'):
            return {'status': 'FAILED' if body.get('error') else 'COMPLETED'}
        return {}

    def reports(self):
        return [(p.split('/')[-1], b.get('status') if b else None) for p, b in self.calls if '/strips/' in p]


class FakePrinter:
    def __init__(self, fail_on=None, error=None, open_error=None):
        self.printed = []
        self.fail_on, self.error, self.open_error = fail_on, error, open_error

    def __enter__(self):
        if self.open_error:
            raise self.open_error
        return self

    def __exit__(self, *exc):
        pass

    def print_raster(self, data, chain):
        if len(self.printed) == self.fail_on:
            raise self.error
        self.printed.append((data, chain))


def process(api, printer, c):
    return agent.process_job(api, lambda: printer, c, sleep=lambda s: None, heartbeat_s=3600)


class ProcessJob(unittest.TestCase):
    def test_prints_every_strip_untouched_and_chains_all_but_the_last(self):
        api, printer = FakeApi(), FakePrinter()
        status = process(api, printer, claim(strip(0, fill=0x0F), strip(1, fill=0xF0)))
        self.assertEqual(status, 'COMPLETED')
        self.assertEqual(printer.printed, [(bytes([0x0F]) * 48, True), (bytes([0xF0]) * 48, False)])
        self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'COMPLETED'), ('1', 'PRINTING'), ('1', 'COMPLETED')])
        self.assertEqual(api.calls[-1], ('/print/agent/jobs/job-1/finish', {}))

    def test_unreachable_printer_fails_the_job_without_touching_strips(self):
        api = FakeApi()
        status = process(api, FakePrinter(open_error=agent.PrinterError('printer_unreachable', 'RFCOMM open failed')), claim(strip(0)))
        self.assertEqual(status, 'FAILED')
        self.assertEqual(api.reports(), [])
        self.assertEqual(api.calls[-1][1], {'error': 'printer_unreachable', 'detail': 'RFCOMM open failed'})

    def test_printer_not_ready_before_sending_is_a_safe_failure(self):
        api = FakeApi()
        process(api, FakePrinter(fail_on=0, error=agent.PrinterError('printer_not_ready', 'No tape')), claim(strip(0), strip(1)))
        self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'FAILED')])
        self.assertEqual(api.calls[-1][1]['error'], 'printer_not_ready')

    def test_an_error_while_sending_makes_the_strip_unknown_and_stops(self):
        api, printer = FakeApi(), FakePrinter(fail_on=1, error=agent.PrinterError('print_failed', 'link lost', sent=True))
        process(api, printer, claim(strip(0), strip(1), strip(2)))
        self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'COMPLETED'), ('1', 'PRINTING'), ('1', 'UNKNOWN')])
        self.assertEqual(len(printer.printed), 1, 'nothing after the unknown strip')

    def test_a_raster_of_the_wrong_size_is_refused(self):
        api = FakeApi()
        bad = strip(0)
        bad['lines'] = 99
        process(api, FakePrinter(), claim(bad))
        self.assertEqual(api.reports(), [('0', 'FAILED')])
        self.assertEqual(api.calls[-1][1]['error'], 'print_failed')

    def test_reports_survive_a_flaky_network(self):
        api = FakeApi(fail_times=2)
        self.assertEqual(process(api, FakePrinter(), claim(strip(0))), 'COMPLETED')
        self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'COMPLETED')])

    def test_stopping_mid_print_reports_the_strip_unknown(self):
        api = FakeApi()
        printer = FakePrinter(fail_on=0, error=KeyboardInterrupt())
        with self.assertRaises(KeyboardInterrupt):
            process(api, printer, claim(strip(0)))
        self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'UNKNOWN')])
        self.assertEqual(api.calls[-1][1]['error'], 'interrupted')


class Run(unittest.TestCase):
    def test_a_revoked_agent_stops(self):
        class Revoked(FakeApi):
            def call(self, method, path, body=None):
                raise agent.ApiError(401, 'Unknown agent')
        self.assertEqual(agent.run(Revoked(), FakePrinter, 'fake', sleep=lambda s: None), 2)

    def test_once_handles_one_job(self):
        class OneJob(FakeApi):
            def call(self, method, path, body=None):
                if path == '/print/agent/claim':
                    return claim(strip(0))
                return super().call(method, path, body)
        printer = FakePrinter()
        self.assertEqual(agent.run(OneJob(), lambda: printer, 'fake', once=True, sleep=lambda s: None), 0)
        self.assertEqual(len(printer.printed), 1)


FAKE_WORKER = r"""
import json, sys, base64
mode = sys.argv[1]
if mode == 'unreachable':
    print(json.dumps({'error': {'code': 'printer_unreachable', 'message': 'RFCOMM open failed', 'sent': False}}), flush=True); sys.exit(1)
print('driver noise goes to stderr', file=sys.stderr)
print(json.dumps({'ok': True}), flush=True)
for n, line in enumerate(sys.stdin):
    req = json.loads(line)
    if mode == 'die' and n == 1: sys.exit(3)
    if mode == 'tape' and n == 0:
        print(json.dumps({'error': {'code': 'printer_not_ready', 'message': 'No tape', 'sent': False}}), flush=True); sys.exit(1)
    with open(sys.argv[2], 'a') as log: log.write(f"{len(base64.b64decode(req['raster']))} {req['chain']}\n")
    print(json.dumps({'ok': True}), flush=True)
"""


class Subprocess(unittest.TestCase):
    """The real printer runs in a child process per job, so a stuck Bluetooth channel dies with it."""

    def printer(self, mode, log):
        return agent.SubprocessPrinter('PT-P300', command=[sys.executable, '-c', FAKE_WORKER, mode, log])

    def test_a_job_goes_through_the_child_and_the_child_exits(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = f'{tmp}/log'
            api, printer = FakeApi(), self.printer('ok', log)
            self.assertEqual(agent.process_job(api, lambda: printer, claim(strip(0), strip(1)), sleep=lambda s: None, heartbeat_s=3600), 'COMPLETED')
            self.assertEqual(Path(log).read_text(), '48 True\n48 False\n')
            self.assertIsNone(printer.proc, 'the child is gone after the job')

    def test_child_errors_map_to_safe_or_unknown_outcomes(self):
        with tempfile.TemporaryDirectory() as tmp:
            api = FakeApi()
            agent.process_job(api, lambda: self.printer('unreachable', f'{tmp}/log'), claim(strip(0)), sleep=lambda s: None, heartbeat_s=3600)
            self.assertEqual((api.reports(), api.calls[-1][1]['error']), ([], 'printer_unreachable'))
            api = FakeApi()
            agent.process_job(api, lambda: self.printer('tape', f'{tmp}/log'), claim(strip(0)), sleep=lambda s: None, heartbeat_s=3600)
            self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'FAILED')])
            api = FakeApi()
            agent.process_job(api, lambda: self.printer('die', f'{tmp}/log'), claim(strip(0), strip(1)), sleep=lambda s: None, heartbeat_s=3600)
            self.assertEqual(api.reports(), [('0', 'PRINTING'), ('0', 'COMPLETED'), ('1', 'PRINTING'), ('1', 'UNKNOWN')], 'a child dying mid-strip may have printed')


class DryRun(unittest.TestCase):
    def test_saves_the_raster_and_a_viewable_bitmap(self):
        data = bytearray(2 * agent.LINE_BYTES)
        data[0 * agent.LINE_BYTES + 4] = 0x80  # line 0, head dot 32 = top row of the printable band
        with tempfile.TemporaryDirectory() as tmp:
            with agent.DryRunPrinter(tmp) as p:
                p.print_raster(bytes(data), chain=False)
            files = sorted(Path(tmp).iterdir())
            self.assertEqual([f.suffix for f in files], ['.bin', '.pbm'])
            self.assertEqual(files[0].read_bytes(), bytes(data))
            pbm = files[1].read_bytes()
            header = b'P4\n2 64\n'
            self.assertTrue(pbm.startswith(header))
            self.assertEqual(pbm[len(header)], 0x80, 'ink at x=0 of the top row')
            self.assertEqual(len(pbm), len(header) + 64)


if __name__ == '__main__':
    unittest.main()
