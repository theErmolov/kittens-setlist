# Label printing

Inventory labels print on a **Brother P-touch Cube PT-P300BT** (12 mm TZe tape, 180 DPI, 128-dot head, manual cutter) connected over Bluetooth to a Mac. Admins choose items in **Admin → Inventory**, preview the exact print, and confirm it. A print agent that someone starts on the Mac picks up the confirmed job and prints it.

## Architecture and data flow

```
Admin UI ──POST /print/jobs──▶ Lambda: render labels → printer raster ─▶ DynamoDB (DRAFT)
         ◀── previews (PNG decoded from the stored raster)
         ──POST /print/jobs/:id/confirm──▶ PENDING
Mac agent ──POST /print/agent/claim (every 3 s)──▶ CLAIMED + lease, gets the raster bytes
          ──strips/:n PRINTING → (Bluetooth: upstream driver) → strips/:n COMPLETED|FAILED|UNKNOWN
          ──finish──▶ COMPLETED | FAILED | UNKNOWN ──▶ UI polls the job
```

- **Rendering happens on the server only:** see `api/src/print/`.
  - `layout.ts` turns millimetres into dots and builds each label: `🐱 CODE` for a tag, optionally followed by the name. A cable flag is `🐱 CODE | blank centre | CODE 🐱`.
  - Labels are packed into **strips** of at most 450 mm. The printer's limit is 0.499 m, and every print wastes about 25 mm of tape, so a batch goes out as a few long strips rather than one print per label. A dashed scissor mark comes before every label. There is none after the last label, because the printer's cutter ends the strip.
  - The flag's centre is blank. It has short dashes at the tape edges on the centre line, which is where the cable goes.
  - `render.ts` draws the text and marks with resvg (WebAssembly) and the bundled JetBrains Mono Bold (`api/src/print/assets`, OFL licence).
  - The cat is a ready 1-bit bitmap (`cat-bitmap.ts`) stamped into the raster.
  - `raster.ts` stores each strip exactly as the printer receives it: one 16-byte line per dot along the tape, MSB first, 1 = ink, with the 64 printable dots in the middle of the head. This is the same layout that upstream's `read_png()` produces.
  - The preview PNG is decoded from those same bytes, so the preview is the print.
- **Storage is DynamoDB only**, with no S3:
  - `kittens-print-jobs` holds the job state and label metadata, with optimistic locking on `version`.
  - `kittens-print-strips` holds one item per strip, with the raster as a binary attribute. A full strip is about 50 KB.
  - `kittens-print-agents` holds the paired agents.
  - Every item is measured with `dynamoItemSize()` before anything is written. The 400 KB limit is enforced with a margin (`assertItemFits`), and a batch is written whole or not at all.
  - Splitting a batch into strips keeps each item small. A job holds at most 100 labels.
  - Drafts expire after a day and other jobs after 30 days, through DynamoDB TTL on `expiresAt`.
- **Job lifecycle** (`api/src/lib/print-jobs.ts`): `DRAFT → PENDING → CLAIMED → PRINTING → COMPLETED | FAILED | UNKNOWN`.
  - Claims are atomic conditional writes with a 60 s lease, which the agent's heartbeat (every 15 s) extends.
  - **Lease expiry:** a CLAIMED job that sent nothing goes back to PENDING. A PRINTING job becomes **UNKNOWN**, together with the strip that was on its way.
  - UNKNOWN and FAILED jobs are never reprinted automatically. A person checks the tape and presses *Print again*, which resends only the strips that are not known to be printed.
  - Reports are idempotent. A late report from the same agent can still settle a strip that the timeout marked UNKNOWN.
- **Authorisation:**
  - Admin routes `/print/jobs` and `/print/agents` use the normal admin session.
  - The agent uses its own bearer token on `/print/agent/*`. The token is generated on the Mac, and the server keeps only its SHA-256.
  - An admin approves the agent once by typing the code it shows. Revoking it on the print page locks it out.
  - The Mac takes no inbound connections. The agent starts every request.

## The Brother driver

The agent uses the reverse-engineered driver from [Ircama/PT-P300BT](https://github.com/Ircama/PT-P300BT):
- `labelmaker.py`: reset, configure, completion wait
- `labelmaker_encode.py`: raster transfer encoding
- `ptcbp.py`: protocol commands
- `ptstatus.py`: status parsing
- `native/btcommon.py` and `native/btnative.py`: macOS IOBluetooth RFCOMM through PyObjC

That repository has **no licence**, so it is not copied into this one. `print-agent/setup.sh` clones it into `print-agent/.upstream` (git-ignored) at a pinned commit, `UPSTREAM_COMMIT`. All credit for the protocol work goes to its authors and to the gists it is based on.

The agent (`print-agent/agent.py`) only moves bytes. It does the following:
1. Checks the printer status, requiring no errors and 12 mm tape.
2. Calls upstream's `configure_printer` with chaining for every strip except the last, so there is no feed between strips.
3. Streams `encode_raster_transfer(raster)`.
4. Sends `print` and waits for `Printing completed`.

It never draws or changes the artwork.

Each job is printed in a short-lived child process (`kittens-print _worker`, driven by `SubprocessPrinter`). The main process keeps polling and reporting, while the child holds the Bluetooth connection for the job's strips and then exits. The reason is that macOS fully releases an IOBluetooth RFCOMM channel only when the process that opened it exits. A long-running agent that opened the printer once could not open it again (`RFCOMM open failed`) until it was restarted.

## Running the agent on the Mac

Requirements: macOS with Bluetooth, Python 3, and git. Docker is not needed, and the agent must run natively because it uses IOBluetooth.

1. **Pair the printer** in *System Settings → Bluetooth*. Turn the printer on, and if macOS offers to set it up as a printer, cancel that.
2. **Install the agent:** run `print-agent/setup.sh`. It creates `.venv` with pyserial, pillow, packbits and pyobjc-framework-IOBluetooth, and clones the driver.
3. **Find the printer:** `print-agent/kittens-print devices` lists paired devices, for example `PT-P300BT3798  98-6e-e8-4b-17-3b`. The default `--printer PT-P300` matches by name. A Bluetooth address works too.
4. **Check it without printing:** run `print-agent/kittens-print check`, which should print `tape 12 mm, errors: none`.
   - If the Terminal app is asked for Bluetooth access, allow it in *Privacy & Security → Bluetooth*.
5. **Connect to the app:** run `print-agent/kittens-print pair`. Then type the code it shows into *Admin → Printing → Code from the agent*.
   - The token is saved in `~/.config/kittens-print-agent/config.json` with mode 600.
   - Use `--api URL` for a backend other than production, for example `http://localhost:8787` for the local API.
6. **Print:** run `print-agent/kittens-print run`. It keeps polling until Ctrl-C.
   - `--once` handles a single job.
   - `--dry-run DIR` saves each strip as `.bin` (the raw raster) and `.pbm` (a viewable bitmap) instead of printing.

`--printer` and `--api` go before the command, for example `kittens-print --printer 98-6e-e8-4b-17-3b check`.

## Test print

1. Start the agent as above. The print page then shows it as *Online*.
2. In *Admin → Inventory*, tick one cable and one gear item, then press **Print**.
3. Choose the options and press **Show preview**. The server renders a draft.
4. Press **Print**. The dialog follows the job from *Queued* to *Printing* to *Printed*.

For a test against the local API, run the following:

```sh
VITE_DEV_MOCK=1 npm run dev     # local API on :8787 with sample inventory
KITTENS_PRINT_CONFIG=/tmp/kp.json print-agent/kittens-print --api http://localhost:8787 pair
KITTENS_PRINT_CONFIG=/tmp/kp.json print-agent/kittens-print run       # add --dry-run DIR to skip the tape
```

## Tests

- Renderer, raster, item sizes and the job lifecycle against an in-memory DynamoDB: `npm run test:api` (`api/test/print.test.mjs`).
- Agent job handling with a fake API and printer, with no Bluetooth needed: `python3 -m unittest discover print-agent`.
- The real driver path needs the printer: `kittens-print check`, then a test print.

## Logs and troubleshooting

- **Agent log:** the agent logs to the terminal and to `~/Library/Logs/kittens-print-agent.log` (rotated). Use `-v` for debug output.
  - The upstream driver prints the printer's status registers (errors, tape, phase) during each print.
- **Job errors:** the print page shows each job's status and error. A job's `detail` holds the agent's own message.
- **Server side:** the API's CloudWatch logs (`ApiFunction`) cover rendering and job transitions.

| Symptom | Meaning / fix |
|---|---|
| `printer_unreachable` with `RFCOMM open failed` while `kittens-print check` also fails | Something else holds the printer's channel: another running agent or tool, or the phone app. Stop other agents (`pgrep -fl agent.py`), close the Brother app, then turn the printer off and on. |
| `printer_unreachable` | Bluetooth did not connect. Turn the printer on, check that it appears in `kittens-print devices`, and allow the terminal Bluetooth access. Nothing was printed: *Print again* is safe. |
| `printer_not_ready` | The printer reported an error (cover, tape, battery) or a tape other than 12 mm. Nothing was printed. |
| `print_failed` / `UNKNOWN` | Something broke while data was being sent. Look at the tape before you retry. |
| `agent_lost` | The agent stopped heartbeating mid-print (crash, sleep, Wi-Fi). The status is UNKNOWN, so check the tape. |
| Agent says *not connected* | It was revoked or never approved: run `kittens-print pair` again. |
| Preview missing for an old job | Rasters expire with the job after 30 days. |

## Replacing the cat

Put the new artwork (black on white, any size) at `api/print-art/cat.png`, then run `node api/scripts/convert-cat.mjs`.
- The script crops the white margins, scales the drawing to 64 dots tall by area averaging, and writes `api/src/print/cat-bitmap.ts`.
- `--threshold` (default 0.4) trades thin lines against blotches.

## Connector photos

The ❓ next to the power-plug choice (`src/components/inventory/ConnectorHelp.svelte`) shows photos from Wikimedia Commons in `static/connectors/`, credited in the popover. They are 330 px thumbnails, unedited:

| File | Source | Author | Licence |
|---|---|---|---|
| `C13.jpg` | [IEC 60320 C13 connector](https://commons.wikimedia.org/wiki/File:IEC_60320_C13_connector.jpg) | Christiankral | CC BY 4.0 |
| `C7.jpg` | [IEC 60320 C7 connector](https://commons.wikimedia.org/wiki/File:IEC_60320_C7_connector.jpg) | Swift.Hg | CC BY-SA 3.0 |
| `C5.jpg` | [IEC 60320 C5 connector](https://commons.wikimedia.org/wiki/File:IEC_60320_C5_connector.jpg) | Swift.Hg | CC BY-SA 3.0 |
| `powerCON.jpg` | [Neutrik PowerCON type B](https://commons.wikimedia.org/wiki/File:Neutrik_PowerCON_type_B.jpg) | DJSparky | CC BY-SA 4.0 |
