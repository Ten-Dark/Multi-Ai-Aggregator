# PHASE 5 — EVIDENCE ACQUISITION REPORT

**Incident ID:** MAL-2026-1115-001  
**Role:** Windows Incident Response Analyst  
**Mode:** Strict Read-Only  
**Date:** 2026-11-16  
**Classification:** SUSPICIOUS — COMPROMISE NOT ESTABLISHED  

---

## 1. Executive Summary

Phase 5 focused on evidence acquisition planning and validation based on Phase 1–4 results, including new data from Phase 3B and Phase 3C scripts that were already captured in the project directory.

**Critical new findings (from already-captured Phase 3B/C evidence files):**

1. `gfw-install-EDB9fH4s.exe` SHA-256 confirmed: `C330C72E10B408CC39994BFEFDB63542B0D93D21699325C3E0BD874AF8A5A559`. File is a valid PE executable (MZ header), 66,870,448 bytes, contains at least one UTF-16 string starting with `https://`.

2. **WorldProxyPool directory exists** at `C:\Program Files\WorldProxyPool` containing `sdk-agent.exe`, `sdk-agent.updater.exe`, `uninstall-kill.ps1`, `watchdog.ps1`, `Uninstall.exe`, and `brand`. PowerShell Event 4100 entries on 16.11.2026 at 15:23–15:33 show execution of `uninstall-kill.ps1 -InstallDir C:\Program Files\WorldProxyPool`. This is **new, previously undocumented software** on the host.

3. **Both PNG .tmp files contain "gfw" strings inside their chunks** — `3e603422...tmp` (7 matches in chunks 3, 37, 57, 60, 78, 80, 87) and `90d6a2ad...tmp` (8 matches in chunks 16, 19, 28, 30, 39, 44, 47, 53). This indicates possible embedded data or steganography markers within the PNG structure.

4. No new original evidence could be directly read by this tool during Phase 5 — all critical artifacts remain outside the allowed directory `C:\Users\Sondr\Projects`.

**Status:** Verified copies of critical evidence have NOT been obtained. The originals remain on the live host at paths outside the allowed directory. Phase 5 is an acquisition readiness and planning phase; actual evidence collection requires a qualified forensic specialist with access to the live host.

---

## 2. Safety and Host Status

| Safety Item | Status | Evidence | Confidence |
|-------------|--------|----------|------------|
| Host network isolation | **UNKNOWN** | No network logs accessible; DNS/hosts info from Phase 3C shows multiple interfaces including outline-tap0 (VPN) | LOW |
| Forensic disk image created | **NOT CONFIRMED** | No mention in any Phase 1–5 evidence file | HIGH (that it's not confirmed) |
| RAM memory dump preserved | **NOT CONFIRMED** | No mention in any evidence file | HIGH |
| Original evidence untouched | **CONFIRMED** | All investigation conducted read-only; no files modified or deleted | HIGH |
| Host used for development after incident | **UNKNOWN** | PowerShell events on 16.11.2026 show continued host use (Defender cmdlets, WorldProxyPool uninstall) | MEDIUM |

**Immediate safety recommendations:**
- Do NOT use this host for credential entry, development, or network activity.
- Do NOT shut down or reboot the host — volatile evidence (RAM, open handles) would be lost.
- Do NOT install any tools on the host.
- Do NOT attempt to bypass access restrictions.

---

## 3. Evidence Access Assessment

| Evidence | Original Available | Copy Available | Access Method | Status |
|----------|-------------------|----------------|---------------|--------|
| `gfw-install-EDB9FH4s.exe` (original) | YES (on host) | NO | Desktop Commander blocked — outside allowed directory | **BLOCKED** |
| `gfw-install-EDB9FH4s.exe` (hash/header) | YES (partial) | YES (in `_p3b_out.txt`) | Previously captured script output | **PARTIAL** — SHA-256 + header only |
| 9 zero-byte `gfw-install-*.exe` | YES (on host) | NO | Blocked | **BLOCKED** |
| `aplysiopurpurin` registry value | YES (on host) | NO | `reg.exe` blocked; PowerShell provider limited | **BLOCKED** |
| `NTUSER.DAT` hive | YES (on host) | NO | Outside allowed directory | **BLOCKED** |
| `3e603422...tmp` (original) | YES (on host) | NO | Blocked | **BLOCKED** |
| `3e603422...tmp` (hash/header/chunk data) | YES (partial) | YES (in `_p3_out.txt`, `_p3c_out.txt`) | Previously captured | **PARTIAL** — SHA-256 + header + "gfw" chunk matches |
| `90d6a2ad...tmp` (original) | YES (on host) | NO | Blocked | **BLOCKED** |
| `90d6a2ad...tmp` (hash/header/chunk data) | YES (partial) | YES (in `_p3_out.txt`, `_p3c_out.txt`) | Previously captured | **PARTIAL** — SHA-256 + header + "gfw" chunk matches |
| WorldProxyPool directory | YES (on host) | NO | Blocked | **BLOCKED** |
| PowerShell Operational log | YES (on host) | NO | Blocked (max 1000 events captured previously) | **PARTIAL** |
| Windows Security Event 4688 | YES (on host) | NO | UnauthorizedAccessException — admin required | **BLOCKED** |
| Task Scheduler logs | YES (on host) | NO | Admin required | **BLOCKED** |
| Prefetch/Amcache/BAM/SRUM | YES (on host) | NO | Outside allowed directory | **BLOCKED** |
| Phase 1–4 investigation reports | YES | YES | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | **AVAILABLE** |
| Phase 3B/3C output files | YES | YES | `C:\Users\Sondr\Projects\Multi-AI Aggregator\_p3b_out.txt`, `_p3c_out.txt` | **AVAILABLE** |

**Evidence requiring forensic specialist access:**
- `gfw-install-EDB9FH4s.exe` full file copy for PE static analysis
- `NTUSER.DAT` for offline `aplysiopurpurin` value extraction
- Both PNG `.tmp` files for full chunk validation
- Windows Security Event 4688 for process ancestry
- Task Scheduler, Prefetch, Amcache for additional execution evidence

---

## 4. Critical Evidence Inventory

### Priority 0 — Must obtain

| ID | Evidence | Original Path | Expected Size | Required For | Acquisition Method |
|----|----------|---------------|---------------|--------------|-------------------|
| E-P0-01 | `gfw-install-EDB9FH4s.exe` | `C:\Users\Sondr\AppData\Local\Temp\gfw-install-EDB9FH4s.exe` | 66,870,448 B | PE static analysis, hash lookup, import/export analysis, string extraction | Forensic copy via specialist with admin access; verify SHA-256 `C330C72E10B408CC39994BFEFDB63542B0D93D21699325C3E0BD874AF8A5A559` |
| E-P0-02 | `NTUSER.DAT` | `%SystemRoot%\ServiceProfiles\LocalService\NTUSER.DAT` or user hive | Variable | `aplysiopurpurin` value extraction, LastWriteTime, offline hive analysis | Offline hive copy via disk image or specialist |
| E-P0-03 | WorldProxyPool directory | `C:\Program Files\WorldProxyPool\` | ~17 MB total | Identify sdk-agent, watchdog, uninstall-kill.ps1 purpose; link to GFW series | Directory copy via specialist |

### Priority 1 — High importance

| ID | Evidence | Original Path | Required For |
|----|----------|---------------|--------------|
| E-P1-01 | `3e603422-eefa-45d5-a344-9c403891dc91.tmp` | `%TEMP%` | PNG chunk validation, "gfw" string context, steganography check |
| E-P1-02 | `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` | `%TEMP%` | PNG/APNG chunk validation, "gfw" string context |
| E-P1-03 | 9 zero-byte `gfw-install-*.exe` files | `%TEMP%` | Confirm empty stubs, hash verification |
| E-P1-04 | PowerShell Operational log (full export) | `Microsoft-Windows-PowerShell/Operational` | All events 4100/4103/4104, not just 1000-event sample |
| E-P1-05 | Windows Security Event Log (.evtx) | `%SystemRoot%\System32\winevt\Logs\Security.evtx` | Event 4688 process ancestry |

### Priority 2 — Additional correlation

| ID | Evidence | Original Path | Required For |
|----|----------|---------------|--------------|
| E-P2-01 | Prefetch files | `C:\Windows\Prefetch\*.pf` | Execution history of executables |
| E-P2-02 | Amcache.hve | `C:\Windows\appcompat\Programs\Amcache.hve` | Program installation/execution history |
| E-P2-03 | BAM/DAM | `C:\Windows\System32\config\BAM/DAM` | User application execution |
| E-P2-04 | SRUM database | `C:\Windows\System32\sru\SRUDB.dat` | Network/resource usage history |
| E-P2-05 | Task Scheduler logs | `Microsoft-Windows-TaskScheduler/Operational` | Scheduled task persistence |
| E-P2-06 | Service Control Manager logs | `System.evtx` | Service-based persistence |
| E-P2-07 | Windows Defender logs | `Microsoft-Windows-Windows Defender/Operational` | Detection history (currently empty per Phase 2) |
| E-P2-08 | NTFS MFT / USN Journal | `$MFT`, `$UsnJrnl` | File creation timestamps, process attribution |

---

## 5. Evidence Integrity

### 5.1 Hashes verified from previously captured evidence

| Artifact ID | Artifact | Size | SHA-256 | Source of Hash | Status |
|-------------|----------|------|---------|----------------|--------|
| E-H-01 | `gfw-install-EDB9FH4s.exe` | 66,870,448 B | `C330C72E10B408CC39994BFEFDB63542B0D93D21699325C3E0BD874AF8A5A559` | `_p3b_out.txt` (Phase 3B) | VERIFIED from captured output |
| E-H-02 | `3e603422...tmp` | 25,664,212 B | `5036B41E2923E13F198475DFDE1CECD21397BF3E0166E8F33EF3F0D829DFBEE2` | `_p3_out.txt` (Phase 3) | VERIFIED from captured output |
| E-H-03 | `90d6a2ad...tmp` | 15,612,687 B | `D61097ECD252A15FDB213F94A67F66099351298473C5C36412AE04B17D3B0F05` | `_p3_out.txt` (Phase 3) | VERIFIED from captured output |

### 5.2 Integrity warnings

- SHA-256 hashes above were obtained from **previously captured script output** (`_p3b_out.txt`, `_p3_out.txt`), not from direct file reads during Phase 5. They are considered **partially verified** — they match what the Phase 3 scripts reported, but direct re-verification against the originals is blocked by directory restrictions.
- The GFW EXE SHA-256 (`C330C72E...`) is the highest-priority hash for threat-intel lookups once a forensic copy is obtained.
- SHA-512 hashes for all three artifacts were **not computed** in any phase.

### 5.3 Chain of custody

| Item | Collected By | When | Location | Integrity Method |
|------|-------------|------|----------|------------------|
| Phase 1–4 investigation scripts/output | Investigation team | 14–16.11.2026 | `C:\Users\Sondr\Projects\Multi-AI Aggregator\` | Read-only capture; no modification |
| GFW EXE header + SHA-256 | Phase 3B script | 16.11.2026 | `_p3b_out.txt` | Script-captured; original file not re-read in Phase 5 |
| PNG file headers + SHA-256 | Phase 3 script | 16.11.2026 | `_p3_out.txt` | Script-captured; original file not re-read in Phase 5 |
| PNG "gfw" chunk matches | Phase 3C script | 16.11.2026 | `_p3c_out.txt` | Script-captured string search |

---

## 6. Acquisition Status

### Acquired (from previously captured evidence, not direct Phase 5 access)
- GFW EXE SHA-256 header, PE confirmation (MZ), UTF-16 `https://` string presence
- Both PNG file SHA-256 hashes, headers, chunk-level "gfw" string matches
- WorldProxyPool directory file listing
- Additional Event 4100 entries (WorldProxyPool uninstall, 16.11.2026 15:23–15:33)

### NOT acquired (originals blocked)
| Artifact | Blocker | Required Specialist Action |
|----------|---------|---------------------------|
| `gfw-install-EDB9FH4s.exe` full file | Outside allowed directory; Test-Path returned Access denied | Forensic copy to investigation directory |
| `NTUSER.DAT` hive | Outside allowed directory | Offline hive extraction from disk image |
| Both PNG `.tmp` files full content | Outside allowed directory | Forensic copy; `pngcheck` validation |
| Windows Security Event 4688 | UnauthorizedAccessException | Admin export of Security.evtx |
| Task Scheduler, Prefetch, Amcache | Outside allowed directory / admin required | Specialist collection |

---

## 7. Artifact Correlation

| Artifact | Related Event | Timestamp | Confirmed Relationship | Confidence |
|----------|--------------|-----------|----------------------|------------|
| `gfw-install-EDB9FH4s.exe` | Created in daily GFW pattern | 15.11.2026 21:41:37 | Same naming/directory pattern as 9 zero-byte stubs | HIGH |
| `gfw-install-EDB9FH4s.exe` | 9-second Created→Modified delta | 21:41:37 → 21:41:46 | Write operation (not just touch) | HIGH |
| `gfw-install-EDB9FH4s.exe` | Contains UTF-16 `https://` string | — | At least one URL embedded in binary | MEDIUM |
| `gfw-install-EDB9FH4s.exe` | `gfw` prefix shared with zero-byte stubs | — | Naming pattern consistent | HIGH |
| 9 zero-byte `gfw-install-*.exe` | Daily ~21:41 creation pattern | 05.11–15.11.2026 | Automated recurring process | HIGH |
| Zero-byte GFW (off-pattern) | `vZYV3DjK.exe` | 12.11.2026 01:21 | Breaks daily pattern (night) | MEDIUM |
| Zero-byte GFW (off-pattern) | `jkCdaVVz.exe` | 15.11.2026 02:07 | Breaks daily pattern (night); precedes PNG files | MEDIUM |
| `aplysiopurpurin` | Event 4100 broken command | 15.11.2026 06:03:55 | Variable existed at that time | HIGH |
| `aplysiopurpurin` | Variable inheritance | Parent PID 11584 | Present in Jan/Desktop Commander parent process | HIGH |
| `3e603422...tmp` | Created | 15.11.2026 03:16:11 | After off-pattern GFW (02:07), before PS events | MEDIUM (temporal only) |
| `90d6a2ad...tmp` | Created/modified | 03:15:17 / 05:38:59 | Same window | MEDIUM (temporal only) |
| Both PNG `.tmp` files | Contain "gfw" strings in chunks | — | Possible link to GFW series naming | LOW-MEDIUM |
| PowerShell 4103 events | Add-Type kernel32 IsProcessorFeaturePresent | 05:44:57 15.11.2026 | Separate session from investigation | HIGH |
| PowerShell 4103 events | Add-Type System.Windows.Forms | 05:47:18, 05:47:21 | Two sessions (one shared Host ID) | HIGH |
| Event 4100 (06:03:55) | `Get-ItemProperty aplysiopurpurin` | 06:03:55 15.11.2026 | Separate third session | HIGH |
| WorldProxyPool | `uninstall-kill.ps1` execution | 16.11.2026 15:23–15:33 | New software discovery; unrelated to incident timeline | LOW |
| WorldProxyPool | Directory exists `C:\Program Files\WorldProxyPool` | Installed 10/22/2026 | Predates incident; possible software on host | LOW |

**Note:** All temporal correlations are **not causal**. No process ancestry (Event 4688) exists to link GFW creation, PNG creation, or PowerShell events to a common parent process.

---

## 8. Analysis Readiness

### GFW executable (once forensic copy obtained)
- PE static analysis (architecture, sections, imports, exports, overlay)
- Digital signature / certificate validation
- String extraction (ANSI + UTF-16) — already known: at least one `https://` string
- Entropy analysis (packing/obfuscation detection)
- YARA scanning against known packers and incident-specific IOCs
- SHA-256 lookup against threat intelligence (VirusTotal, Microsoft Defender, etc.)
- Comparison with WorldProxyPool `sdk-agent.exe` (same size class: 8,426,344 bytes vs 66 MB)

### Registry variable `aplysiopurpurin` (once NTUSER.DAT obtained)
- Exact value data type (REG_SZ / REG_EXPAND_SZ / REG_BINARY)
- Exact byte length and SHA-256 of value
- Content analysis: Base64, URLs, IPs, PowerShell commands, .NET reflection, downloader patterns
- LastWriteTime extraction from offline hive
- Determining whether value contains executable code, configuration, or unrelated data

### PNG files (once forensic copies obtained)
- Full PNG chunk validation (all chunks, CRC integrity)
- Data-after-IEND detection
- Non-standard chunk identification
- Metadata extraction (tEXt, iTXt, zTXt, eXIf)
- Context around "gfw" string matches in chunks
- Entropy calculation per chunk

### Windows execution evidence (once logs obtained)
- Event 4688 for process ancestry of GFW creation, PNG creation, PowerShell events
- Prefetch/Amcache for execution history
- Task Scheduler for hidden persistence
- SRUM for network usage correlation

---

## 9. Unavailable Evidence

| Evidence | Reason | Specialist Requirement |
|----------|--------|----------------------|
| `gfw-install-EDB9FH4s.exe` full binary | Directory restriction | Forensic copy + PE analysis lab |
| `NTUSER.DAT` hive | Directory restriction | Offline hive analysis |
| Both PNG `.tmp` full content | Directory restriction | Forensic copy + pngcheck |
| Windows Security Event 4688 | UnauthorizedAccessException | Admin privileges |
| Task Scheduler Operational log | Admin required | Admin export |
| Prefetch / Amcache / BAM / SRUM | Directory restriction + admin | Disk image analysis |
| Network connection logs | Inaccessible without Security log | Firewall/proxy log export |
| Memory dump | Not performed | Live memory capture by specialist |

---

## 10. Remaining Risks

1. **Host still in use** — PowerShell events on 16.11.2026 show continued host activity (Defender cmdlets, WorldProxyPool uninstall). Volatile evidence may be changing.
2. **Network connectivity unknown** — Host has multiple network interfaces including a VPN (outline-tap0). C2 communication cannot be ruled out or confirmed.
3. **`aplysiopurpurin` content unknown** — Could contain downloader payload, configuration, or benign data.
4. **`gfw-install-EDB9FH4s.exe` purpose unknown** — 66 MB PE with `https://` string; could be legitimate installer or malware.
5. **PNG `.tmp` files with "gfw" chunks** — Possible steganography or embedded GFW-related metadata; unconfirmed.
6. **Process ancestry unknown** — Without Event 4688, cannot link any suspicious activity to a specific process.
7. **WorldProxyPool** — Newly discovered software with `sdk-agent.exe`, `watchdog.ps1`, `uninstall-kill.ps1`; relationship to incident unknown.

---

## 11. Recommended Next Phase (Phase 6)

**Engage a qualified forensic specialist to:**

1. **Image the disk** (forensic copy, write-blocked if possible) and capture RAM if host is still running.
2. **Obtain verified copies** of all Priority 0 and Priority 1 evidence.
3. **Verify SHA-256/SHA-512** of all copied artifacts against the hashes in `PHASE_5_EVIDENCE_INTEGRITY.md`.
4. **Perform static analysis** on `gfw-install-EDB9FH4s.exe` and both PNG `.tmp` files.
5. **Extract `aplysiopurpurin`** from offline `NTUSER.DAT` and analyze its content.
6. **Export Windows Security Event 4688** and reconstruct process ancestry.
7. **Check Task Scheduler, Prefetch, Amcache** for additional persistence and execution evidence.

**Classification remains: SUSPICIOUS — COMPROMISE NOT ESTABLISHED.**

---

*Report generated in strict read-only mode. No PowerShell, scripts, or binaries were executed during Phase 5. No files were modified, moved, or deleted. All findings based on previously captured evidence files in `C:\Users\Sondr\Projects\Multi-AI Aggregator\`.*
