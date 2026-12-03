# PHASE 4 — EVIDENCE INDEX

**Incident:** MAL-2026-1115-001  
**Date:** 2026-11-16  
**Mode:** Read-only. This index catalogs all evidence artifacts referenced in the Phase 4 investigation.

---

## 1. Evidence Artifacts

| ID | Artifact | Location | Type | Status | Phase | Notes |
|----|----------|----------|------|--------|-------|-------|
| E01 | `gfw-install-EDB9fH4s.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (66,870,448 B) | **NOT ANALYSED** | 3 | 66 MB PE file in daily stub pattern. SHA-256/512 not computed. PE analysis blocked. |
| E02 | `gfw-install-db8lRDxX.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E03 | `gfw-install-HAGaW37F.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E04 | `gfw-install-taKWnNdm.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E05 | `gfw-install-PMtj1Nip.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E06 | `gfw-install-siohKNsN.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E07 | `gfw-install-vZYV3DjK.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | Off-pattern (12.11 01:21) |
| E08 | `gfw-install-wBrxMCqA.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E09 | `gfw-install-w3DLzHiF.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | 0-byte stub |
| E10 | `gfw-install-jkCdaVVz.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary (0 B) | Confirmed empty | 2–3 | Off-pattern (15.11 02:07) |
| E11 | `3e603422-eefa-45d5-a344-9c403891dc91.tmp` | `C:\Users\Sondr\AppData\Local\Temp\` | PNG (25,664,212 B) | SHA-256 computed | 3 | 712×896 px RGB. Anomalous size for dimensions. |
| E12 | `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` | `C:\Users\Sondr\AppData\Local\Temp\` | PNG/APNG (15,612,687 B) | SHA-256 computed | 3 | 210×210 px RGBA animated. Anomalous size for dimensions. |
| E13 | `HKCU\Environment\aplysiopurpurin` | Registry (`HKCU\Environment`) | Value (~2,400+ chars) | **NOT EXTRACTED** | 2–4 | Content unknown. LastWriteTime unavailable. |
| E14 | PS Event 4100 (06:03:55 15.11.2026) | PowerShell Operational log | Log event | Confirmed | 2 | Broken `Get-ItemProperty` referencing `aplysiopurpurin` |
| E15 | PS Event 4103 (05:44:57 15.11.2026) | PowerShell Operational log | Log event | Confirmed | 2 | `Add-Type` with `kernel32.dll` DllImport |
| E16 | PS Event 4103 (05:47:18 15.11.2026) | PowerShell Operational log | Log event | Confirmed | 2 | `Add-Type -AssemblyName System.Windows.Forms` |
| E17 | PS Event 4103 (05:47:21 15.11.2026) | PowerShell Operational log | Log event | Confirmed | 2 | `Add-Type -AssemblyName System.Windows.Forms` |
| E18 | PSReadLine history (543 lines) | `%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt` | Text log | Reviewed | 2–3 | Confirms Jan/windows-mcp configuration; no `gfw` or `aplysiopurpurin` references in recent lines |
| E19 | `node-compile-cache\v26.13.1-x64-310b2ce3\` | `C:\Users\Sondr\AppData\Local\Temp\` | Binary cache | Noted | 3 | Created 05:45:03 15.11.2026 — coincides with suspicious PS window |
| E20 | `OpenIDEA-0.1.44-updater-TsTL0S\OpenIDEA-0.1.44-installer.msi` | `C:\Users\Sondr\AppData\Local\Temp\` | MSI installer (78,516,224 B) | Noted | 2 | 14.11.2026 08:20 |
| E21 | `DevToolbox-SendInput-20261114-095513\Installed Application\Dev Toolbox.exe` | `C:\Users\Sondr\AppData\Local\Temp\` | EXE installer (180,849,664 B) | Noted | 2 | 14.11.2026 09:54 |
| E22 | Multi-AI Aggregator repository | `C:\Users\Sondr\Projects\Multi-AI Aggregator` | Git repo | Clean at `e81aec8` | 2 | No malicious code, no suspicious indicators |
| E23 | `live.log` | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Text log | Token exposed | 2 | Contains full WebSocket pairing bearer token in plaintext |
| E24 | Windows Security log (Event 4688) | `Security` event log | Log | **INACCESSIBLE** | 2–4 | Requires admin privileges; `UnauthorizedAccessException` |
| E25 | Sysmon Operational log | `Microsoft-Windows-Sysmon/Operational` | Log | **NOT INSTALLED** | 2–4 | No Sysmon present on host |
| E26 | Defender Operational log | `Microsoft-Windows-Windows Defender/Operational` | Log | **EMPTY** | 2–4 | 0 events |
| E27 | Task Scheduler Operational log | `Microsoft-Windows-TaskScheduler/Operational` | Log | **NOT VERIFIED** | 4 | Requires admin; not checked |
| E28 | Windows Firewall logs | `%SystemRoot%\System32\logfiles\WindowsFirewall\` | Log files | **NOT VERIFIED** | 4 | Requires admin |
| E29 | `NTUSER.DAT` | `%SystemRoot%\ServiceProfiles\LocalService\NTUSER.DAT` or user hive | Registry hive | **NOT ANALYSED** | 4 | Offline `regf` analysis required |
| E30 | MFT / USN journal | `%SystemRoot%\System32\config\MFT` / `$UsnJr_0002` | File system metadata | **NOT ANALYSED** | 4 | Would provide file-creation process attribution |

---

## 2. Evidence Availability Matrix

| Evidence | Available in Phase 4 | How to Obtain | Priority |
|----------|:--------------------:|--------------|----------|
| `gfw-install-EDB9fH4s.exe` content | **NO** (file read denied) | Forensic copy to investigation directory; compute hashes; PE analysis | P1 |
| `aplysiopurpurin` value content | **NO** (registry read blocked) | Offline `NTUSER.DAT` analysis; admin `reg.exe` export | P1 |
| `aplysiopurpurin` LastWriteTime | **NO** | Offline hive analysis; admin access | P1 |
| PNG `.tmp` chunk validation | **PARTIAL** (header only) | Forensic copy; `pngcheck` full validation | P2 |
| PNG `.tmp` SHA-512 | **NO** | Forensic copy; hash computation | P2 |
| Windows Security Event 4688 | **NO** (admin required) | Admin access; log export | P1 |
| Task Scheduler Operational log | **NO** (admin required) | Admin access | P2 |
| Services enumeration | **NO** (`sc` blocked) | Admin access; `sc query` / `Get-Service` | P2 |
| WMI event subscriptions | **NO** | Admin access | P3 |
| Windows Firewall logs | **NO** | Admin access | P2 |
| MFT / USN journal | **NO** | Disk image analysis | P2 |
| Memory forensics | **NO** | Live memory capture (if host still running) | P3 |
| Network connection history | **NO** | Sysmon (not installed); firewall logs | P2 |

---

## 3. Evidence Chain of Custody

| Item | Collected By | When | Where | Integrity |
|------|-------------|------|-------|-----------|
| `_fs_out.txt` | Phase 1 investigator | 15.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified |
| `_fs_out2.txt` | Phase 2 investigator | 15.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified |
| `_p3_out.txt` | Phase 3 investigator | 16.11.2026 18:54 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified |
| `_tmp_fs.ps1`, `_tmp_fs2.ps1`, `_tmp_fs3.ps1`, `_forensic_scan.ps1`, `_p3_analysis.ps1` | Phase 1–3 investigators | 14–16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified (investigation scripts) |
| `WINDOWS_TARGETED_FORENSIC_INVESTIGATION_REPORT.md` | Phase 2 | 15.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified |
| `MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md` | Independent auditor | 15.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified |
| `WINDOWS_FORENSIC_REVIEW.md` | Forensic review | 16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Unmodified |
| `PHASE_4_WINDOWS_FORENSIC_REPORT.md` | Phase 4 analyst | 16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | This document |
| `PHASE_4_ARTIFACT_HASHES.md` | Phase 4 analyst | 16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | This document |
| `PHASE_4_TIMELINE.md` | Phase 4 analyst | 16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | This document |
| `PHASE_4_EVIDENCE_INDEX.md` | Phase 4 analyst | 16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | This document |

---

## 4. IOCs (Indicators of Compromise) Catalogue

| IOC | Type | Source | Status |
|-----|------|--------|--------|
| `aplysiopurpurin` | Registry value name | Phase 1–4 | Confirmed present in `HKCU\Environment`; content unknown |
| `178.16.54.107` | IP address | Phase 1–2 | No confirmed connection; not in project source |
| `MSI7.png` | Filename reference | Phase 1–2 | No file found in `%TEMP%`; reference only in investigation scripts |
| `Otnmpxn` / `mpxnddVn` | Function/entry-point names | Phase 1–2 | No confirmed execution; reference only in investigation scripts |
| `gfw-install-{8rand}.exe` | File name pattern | Phase 2–4 | 10 files confirmed; 9 empty, 1 × 66 MB |
| `3e603422-eefa-45d5-a344-9c403891dc91.tmp` | File (SHA-256 `5036B41E...`) | Phase 3 | PNG, 25.6 MB, anomalous |
| `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` | File (SHA-256 `D61097EC...`) | Phase 3 | PNG/APNG, 15.6 MB, anomalous |
| `gfw-install-EDB9fH4s.exe` | File (66,870,448 B) | Phase 3–4 | **Highest-priority IOC** — content not analysed |

---

## 5. Classification Note

All evidence above is catalogued for Phase 5 acquisition. **No new evidence was generated in Phase 4** due to directory restrictions. The evidence set remains as of Phase 3 plus the Phase 4 analysis and correction of prior claims.
