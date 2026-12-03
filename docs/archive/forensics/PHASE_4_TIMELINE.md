# PHASE 4 — TIMELINE

**Incident:** MAL-2026-1115-001  
**Date:** 2026-11-16  
**Timezone:** UTC+3 (local to the affected host)  
**Mode:** Read-only. No new events generated.

---

## 1. Confirmed Event Timeline

All events below are confirmed by file-system metadata or Windows Event Log entries.

| # | Date/Time | Event | Source | Category |
|---|-----------|-------|--------|----------|
| T01 | 05.11.2026 21:41:38 | `gfw-install-db8lRDxX.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T02 | 06.11.2026 21:41:37 | `gfw-install-HAGaW37F.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T03 | 07.11.2026 21:41:37 | `gfw-install-taKWnNdm.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T04 | 08.11.2026 21:41:38 | `gfw-install-PMtj1Nip.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T05 | 09.11.2026 21:43:03 | `gfw-install-siohKNsN.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T06 | **12.11.2026 01:21:11** | `gfw-install-vZYV3DjK.exe` created (0 B, Archive) — **OFF-PATTERN (night)** | `%TEMP%` file system | GFW anomaly |
| T07 | 12.11.2026 21:41:38 | `gfw-install-wBrxMCqA.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T08 | 13.11.2026 21:42:35 | `gfw-install-w3DLzHiF.exe` created (0 B, Archive) | `%TEMP%` file system | GFW series |
| T09 | 14.11.2026 08:20:55 | `OpenIDEA-0.1.44-updater-TsTL0S\OpenIDEA-0.1.44-installer.msi` in `%TEMP%` (78,516,224 B) | `%TEMP%` file system | Installer |
| T10 | 14.11.2026 09:54:56 | `DevToolbox-SendInput-20261114-095513\Installed Application\Dev Toolbox.exe` in `%TEMP%` (180,849,664 B) | `%TEMP%` file system | Installer |
| T11 | 14.11.2026 13:09–14:27 | Zen Browser profile testing activity (`mai-*` directories in `%TEMP%`) | `%TEMP%` file system | Dev activity |
| T12 | 14.11.2026 18:15 | Add-Type System.IO.Compression events (investigation scripts) | PS 4103 | Investigation |
| T13 | **15.11.2026 02:07:08** | `gfw-install-jkCdaVVz.exe` created (0 B, Archive) — **OFF-PATTERN (night)** | `%TEMP%` file system | GFW anomaly |
| T14 | **15.11.2026 03:15:17** | `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` created (15,612,687 B, PNG/APNG) | `%TEMP%` file system | PNG .tmp |
| T15 | **15.11.2026 03:16:11** | `3e603422-eefa-45d5-a344-9c403891dc91.tmp` created (25,664,212 B, PNG) | `%TEMP%` file system | PNG .tmp |
| T16 | 15.11.2026 03:17:36 | `3e603422...tmp` modified | `%TEMP%` file system | PNG .tmp |
| T17 | 15.11.2026 05:38:59 | `90d6a2ad...tmp` modified | `%TEMP%` file system | PNG .tmp |
| T18 | **15.11.2026 05:44:57** | PS 4103: `Add-Type` with `[DllImport("kernel32.dll")] IsProcessorFeaturePresent` | PS Operational log | Suspicious PS |
| T19 | 15.11.2026 05:45:03 | `node-compile-cache\v26.13.1-x64-310b2ce3\` files created | `%TEMP%` file system | Node activity |
| T20 | **15.11.2026 05:47:18** | PS 4103: `Add-Type -AssemblyName System.Windows.Forms` | PS Operational log | Suspicious PS |
| T21 | **15.11.2026 05:47:21** | PS 4103: `Add-Type -AssemblyName System.Windows.Forms` | PS Operational log | Suspicious PS |
| T22 | **15.11.2026 06:03:55** | PS 4100: broken `Get-ItemProperty` command referencing `aplysiopurpurin` | PS Operational log | Registry read |
| T23 | 15.11.2026 05:38–19:51 | Investigation session (own forensic scripts) | Various | Investigation |
| T24 | 15.11.2026 19:21 | Forensic scripts logged in PS 4104 | PS Operational log | Investigation |
| T25 | **15.11.2026 21:41:37** | `gfw-install-EDB9fH4s.exe` created (66,870,448 B) | `%TEMP%` file system | GFW — **NEW** |
| T26 | 15.11.2026 21:41:46 | `gfw-install-EDB9fH4s.exe` modified | `%TEMP%` file system | GFW |

---

## 2. Probable Correlations (Temporal, Not Causal)

These correlations are based on timing proximity only. They do **not** establish causation without process ancestry data.

| Correlation | Events | Window | Confidence |
|-------------|--------|--------|------------|
| GFW off-pattern → PNG .tmp creation | T13 (02:07) → T14/T15 (03:15–03:16) | ~68 minutes | MEDIUM — temporal sequence is consistent with a staging pattern, but no parent process links them |
| PNG .tmp modification → Suspicious PS events | T17 (05:38:59) → T18–T21 (05:44:57–05:47:21) | ~6 minutes | LOW-MEDIUM — the PNG .tmp was modified 6 minutes before the first suspicious PS event; could be coincidental |
| Node.js activity coincides with suspicious PS events | T19 (05:45:03) → T18–T21 (05:44:57–05:47:21) | Overlapping | LOW — a Node.js process was active in the same window; could be a separate dev tool or a compromise stage |
| `aplysiopurpurin` registry read | T22 (06:03:55) | — | UNKNOWN — the command resembles investigator enumeration; attribution not established |

---

## 3. What the Timeline Does NOT Establish

- **When `aplysiopurpurin` was created.** The registry value `LastWriteTime` is unavailable. The 06:03:55 Event 4100 proves the variable existed at that time but not when it was first written.
- **What process created the `gfw-install` series.** No Event 4688, Sysmon, or scheduled task log is available.
- **What process created the PNG `.tmp` files.** No file-system audit trail (USN journal, MFT parsing) was available in Phase 4.
- **Whether any of the events above are related.** Without process ancestry, temporal proximity is the only link.

---

## 4. Gaps in the Timeline

| Gap | Period | Why It Matters | How to Fill |
|-----|--------|----------------|-------------|
| `aplysiopurpurin` creation time | Unknown – 06:03:55 15.11.2026 | Establishes when the variable was injected | Offline `NTUSER.DAT` analysis (`regf` LastWriteTime) |
| `gfw` series parent process | 05.11.2026 21:41 – 15.11.2026 21:41 | Identifies the creating process | Event 4688 (admin), Sysmon, or MFT/USN journal |
| PNG `.tmp` file creation process | 15.11.2026 03:15–05:38 | Identifies the creating process | Event 4688, MFT/USN journal |
| Network connections during incident window | 01.11.2026 – 16.11.2026 | Confirms or refutes C2 contact | Windows Firewall log, Sysmon, or network packet capture (if available) |

---

*All events are drawn from previously captured evidence. No new events were generated in Phase 4.*
