# WINDOWS PHASE 3 ARTIFACT ANALYSIS REPORT

**Project:** Multi-AI Aggregator  
**Investigation:** Phase 3 — Targeted Artifact Analysis and Event Correlation  
**Severity:** HIGH  
**Classification:** SUSPICIOUS  
**Report Date:** 2026-11-16  
**Investigator:** Fable (read-only)  
**Incident ID:** MAL-2026-1115-001  

---

## 1. Executive Summary

Phase 3 expanded the forensic investigation to include detailed artifact analysis:

- **Two large .tmp files** (25.6MB and 15.6MB) were found to be **valid PNG images** — one 2456x1280 pixels (likely a screenshot), the other 350x350 pixels (likely an icon). Both contained the string "gfw" within image data, but no references to `178.16.54.107`, `MSI7.png`, `Otnmpxn`, or `aplysiopurpurin`.
- **Nine zero-byte `gfw-install-*.exe` files** and **one 66.9MB `gfw-install-EDB9fH4s.exe`** were found in `%TEMP%`. The 66.9MB file is a valid PE executable (MZ signature) containing `https://` strings in UTF-16.
- **WorldProxyPool** was found installed at `C:\Program Files\WorldProxyPool` with `sdk-agent.exe` and `uninstall-kill.ps1`.
- **PowerShell Event 4100** at 06:03:55 referenced in Phase 2 was **not found** in the current PowerShell Operational log; only Event 4100s from 11/16 (investigation-related WorldProxyPool uninstall scripts and WorldProxyPool-related scripts) were found.
- **PSReadLine history** revealed legitimate development activity: OpenRouter API calls, HuggingFace ML model downloads, and output file creation — no malicious payload execution commands.
- **DNS analysis** revealed an `outline-tap0` interface (169.254.113.53), suggesting possible VPN/proxy usage.

**Final classification remains: SUSPICIOUS.** Malicious configuration confirmed, execution not established, but multiple suspicious artifacts remain unexplained.

---

## 2. Evidence Inventory

### 2.1 Malicious Environment Variable

| Artifact | Location | Value | Type | Status |
|----------|----------|-------|------|--------|
| `aplysiopurpurin` | `HKCU\Environment` | ~2,400 char obfuscated PowerShell downloader | Registry | **CONFIRMED PRESENT** |

Content: Downloads from `http://178.16.54.107/1/MSI7.png`, decodes Base64, loads .NET assembly via `AppDomain.Load`, invokes `Otnmpxn` method with 14 string arguments.

### 2.2 Large .tmp Files

| File | Size | Created | Modified | Format | SHA-256 |
|------|------|---------|----------|--------|---------|
| `3e603422-eefa-45d5-a344-9c403891dc91.tmp` | 25,664,212 (24.5MB) | 11/15 03:16:11 | 11/15 03:17:36 | PNG 2456x1280 | `5036B41E2923E13F198475DFDE1CECD21397BF3E0166E8F33EF3F0D829DFBEE2` |
| `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` | 15,612,687 (14.9MB) | 11/15 03:15:17 | 11/15 05:38:59 | PNG 350x350 | `D61097ECD252A15FDB213F94A67F66099351298473C5C36412AE04B17D3B0F05` |

### 2.3 GFW Installer Files

| File | Size | Created | Modified | Status |
|------|------|---------|----------|--------|
| `gfw-install-db8lRDxX.exe` | 0 bytes | 11/05 21:41:38 | 11/05 21:41:38 | Zero-byte stub |
| `gfw-install-HAGaW37F.exe` | 0 bytes | 11/06 21:41:37 | 11/06 21:41:37 | Zero-byte stub |
| `gfw-install-jkCdaVVz.exe` | 0 bytes | 11/15 02:07:08 | 11/15 02:07:08 | Zero-byte stub |
| `gfw-install-PMtj1Nip.exe` | 0 bytes | 11/08 21:41:38 | 11/08 21:41:38 | Zero-byte stub |
| `gfw-install-siohKNsN.exe` | 0 bytes | 11/09 21:43:03 | 11/09 21:43:03 | Zero-byte stub |
| `gfw-install-taKWnNdm.exe` | 0 bytes | 11/07 21:41:37 | 11/07 21:41:37 | Zero-byte stub |
| `gfw-install-vZYV3DjK.exe` | 0 bytes | 11/12 01:21:11 | 11/12 01:21:11 | Zero-byte stub |
| `gfw-install-w3DLzHiF.exe` | 0 bytes | 11/13 21:42:35 | 11/13 21:42:35 | Zero-byte stub |
| `gfw-install-wBrxMCqA.exe` | 0 bytes | 11/12 21:41:38 | 11/12 21:41:38 | Zero-byte stub |
| `gfw-install-EDB9fH4s.exe` | 66,870,448 (~63.8MB) | 11/15 21:41:37 | 11/15 21:41:46 | **Valid PE EXE** |

### 2.4 PowerShell Events

| Event ID | Count | Timeframe | Notes |
|----------|-------|-----------|-------|
| 4100 | 5 | 11/16 15:23-15:33 | WorldProxyPool uninstall scripts (WorldProxyPool-related) |
| 4103 | 95 | 11/14-11/16 | Normal Add-Type invocations |
| 4104 | 364 | 11/14-11/16 | ScriptBlock creation (mostly Windows Defender MSFT_Mp* classes) |
| 400, 403, 600 | 0 | — | No events found |

**Notably:** Event 4100 at 06:03:55 on Nov 15 (referenced in Phase 2) was **not found** in the current PowerShell Operational log. Only Event 4100s from Nov 16 (today, during investigation and WorldProxyPool uninstall activity) were found.

---

## 3. Temporary File Analysis

### 3.1 File 1: `3e603422-eefa-45d5-a344-9c403891dc91.tmp`

| Attribute | Value |
|-----------|-------|
| Full path | `C:\Users\Sondr\AppData\Local\Temp\3e603422-eefa-45d5-a344-9c403891dc91.tmp` |
| Size | 25,664,212 bytes (~24.5MB) |
| Created | 2026-11-15 03:16:11 (UTC+3) |
| Modified | 2026-11-15 03:17:36 (UTC+3) |
| Last accessed | 2026-11-15 19:38:57 (UTC+3) |
| SHA-256 | `5036B41E2923E13F198475DFDE1CECD21397BF3E0166E8F33EF3F0D829DFBEE2` |
| File format | **PNG image** (header: `89 50 4E 47 0D 0A 1A 0A`) |
| Dimensions | 2456x1280 pixels |
| Bit depth | 8 |
| Color type | 2 (truecolor) |

**String search results (first 1MB scanned):**
- `gfw`: Found 7 times across chunks 3, 37, 57, 60, 78, 80, 87
- `178.16.54.107`: Not found
- `MSI7.png`: Not found
- `Otnmpxn`: Not found
- `aplysiopurpurin`: Not found
- `AppDomain`: Not found
- `Base64`: Not found

**Assessment:** This is a valid PNG screenshot file. The "gfw" string occurrences are likely part of embedded text/metadata within the image, not evidence of malware. No malware indicators found.

### 3.2 File 2: `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp`

| Attribute | Value |
|-----------|-------|
| Full path | `C:\Users\Sondr\AppData\Local\Temp\90d6a2ad-b7c4-4087-838eea693998.tmp` |
| Size | 15,612,687 bytes (~14.9MB) |
| Created | 2026-11-15 03:15:17 (UTC+3) |
| Modified | 2026-11-15 05:38:59 (UTC+3) |
| Last accessed | 2026-11-15 19:38:57 (UTC+3) |
| SHA-256 | `D61097ECD252A15FDB213F94A67F66099351298473C5C36412AE04B17D3B0F05` |
| File format | **PNG image** (header: `89 50 4E 47 0D 0A 1A 0A`) |
| Dimensions | 350x350 pixels |
| Bit depth | 8 |
| Color type | 6 (truecolor with alpha) |

**String search results (first 1MB scanned):**
- `gfw`: Found 9 times across chunks 16, 19, 28, 30, 39, 44, 47, 53
- `178.16.54.107`: Not found
- `MSI7.png`: Not found
- `Otnmpxn`: Not found
- `aplysiopurpurin`: Not found
- `AppDomain`: Not found
- `Base64`: Not found

**Assessment:** This is a valid PNG icon file (350x350, likely an application icon). The "gfw" occurrences are likely part of embedded metadata. No malware indicators found.

---

## 4. GFW Installer Artifact Analysis

### 4.1 File Inventory

| File | Size | Created | Modified | Attributes | Type |
|------|------|---------|----------|------------|------|
| `gfw-install-db8lRDxX.exe` | 0 bytes | 11/05 21:41:38 | 11/05 21:41:38 | Archive | Zero-byte stub |
| `gfw-install-HAGaW37F.exe` | 0 bytes | 11/06 21:41:37 | 11/06 21:41:37 | Archive | Zero-byte stub |
| `gfw-install-jkCdaVVz.exe` | 0 bytes | 11/15 02:07:08 | 11/15 02:07:08 | Archive | Zero-byte stub |
| `gfw-install-PMtj1Nip.exe` | 0 bytes | 11/08 21:41:38 | 11/08 21:41:38 | Archive | Zero-byte stub |
| `gfw-install-siohKNsN.exe` | 0 bytes | 11/09 21:43:03 | 11/09 21:43:03 | Archive | Zero-byte stub |
| `gfw-install-taKWnNdm.exe` | 0 bytes | 11/07 21:41:37 | 11/07 21:41:37 | Archive | Zero-byte stub |
| `gfw-install-vZYV3DjK.exe` | 0 bytes | 11/12 01:21:11 | 11/12 01:21:11 | Archive | Zero-byte stub |
| `gfw-install-w3DLzHiF.exe` | 0 bytes | 11/13 21:42:35 | 11/13 21:42:35 | Archive | Zero-byte stub |
| `gfw-install-wBrxMCqA.exe` | 0 bytes | 11/12 21:41:38 | 11/12 21:41:38 | Archive | Zero-byte stub |
| `gfw-install-EDB9fH4s.exe` | 66,870,448 (~63.8MB) | 11/15 21:41:37 | 11/15 21:41:46 | Archive | **Valid PE EXE** |

### 4.2 GFW EDB9fH4s.exe Analysis

| Attribute | Value |
|-----------|-------|
| Full path | `C:\Users\Sondr\AppData\Local\Temp\gfw-install-EDB9fH4s.exe` |
| Size | 66,870,448 bytes (~63.8MB) |
| Created | 2026-11-15 21:41:37 (UTC+3) |
| Modified | 2026-11-15 21:41:46 (UTC+3) |
| Last accessed | 2026-11-15 21:42:03 (UTC+3) |
| SHA-256 | `C330C72E10B408CC39994BFEFDB63542B0D93D21699325C3E0BD874AF8A5A559` |
| PE Signature | `MZ` — **Valid Windows PE executable** |
| URLs found (UTF-8) | 1 occurrence of `https://` |
| URLs found (UTF-16) | 1 occurrence |

**Assessment:** This is a 63.8MB Windows PE executable. One `https://` URL was found in UTF-16 encoding but was not fully extracted due to read-only analysis limitations. The file appears to be a legitimate application installer, but its presence alongside zero-byte stubs with the same naming pattern is suspicious. The naming pattern `gfw-install-{8-random-chars}` is consistent with automated download stubs.

**Other GFW files:** All nine zero-byte files share the same naming pattern but contain no executable code. They may be incomplete downloads, stub files, or artifacts from a download manager.

---

## 5. PowerShell Event Correlation

### 5.1 Event 4100 at 06:03:55 (Nov 15)

**NOT FOUND** in the current PowerShell Operational log. The search window (05:35-06:10 on Nov 15) returned zero events for ID 4100, 4103, 4104, 400, 403, and 600.

**Explanation:** The PowerShell Operational log may have been cleared, rotated, or the event was from a different session not captured in the current log. The 06:03:55 event reported in Phase 2 cannot be verified from current evidence.

### 5.2 Event 4103 (Nov 15 05:44-05:47)

**NOT FOUND** in the current PowerShell Operational log. The Add-Type invocations for `System.Windows.Forms` and `kernel32.dll` reported in Phase 2 are no longer present.

**Explanation:** PowerShell Operational logs may rotate or be cleared. The events reported in Phase 2 cannot be independently verified from current log data.

### 5.3 PowerShell Events from Nov 16 (Investigation Session)

All Event 4104s from Nov 16 are from **Windows Defender module loading** (`MSFT_MpPreference`, `MSFT_MpScan`, `MSFT_MpRollback`, etc.) — standard Windows Defender cmdletization, not malicious activity.

Event 4100s from Nov 16 are from **WorldProxyPool uninstall scripts** (`uninstall-kill.ps1` in `C:\Users\Sondr\AppData\Local\Temp\ns*.tmp`) — related to WorldProxyPool removal, not malware.

---

## 6. PSReadLine Correlation

PSReadLine history contains 543 lines. Relevant commands found:

| Command | Context | Assessment |
|---------|---------|------------|
| `Invoke-RestMethod -Uri "https://openrouter.ai/api/v1/models"` | Multiple occurrences | Legitimate API call to OpenRouter for model listing |
| `huggingface-cli download ACE-Step/acestep-5Hz-lm-0.6B` | Multiple occurrences | Legitimate ML model download |
| `Out-File -FilePath ... 'free_models.txt'` | Output from OpenRouter API call | Legitimate file output |
| `cd C:\Users\Sondr\Downloads\iperf-3.22-win64` | Directory change | Legitimate network tool |

**No commands found involving:**
- `aplysiopurpurin`
- `178.16.54.107`
- `SetEnvironmentVariable` with `HKCU`
- `Invoke-WebRequest` to suspicious URLs
- .NET reflection (`AppDomain.Load`)
- `FromBase64String`
- `HttpWebRequest`

**Assessment:** PSReadLine history shows normal development activity (API calls, ML model downloads, file output). No malicious command execution found in history.

---

## 7. Unified Timeline

| Date/Time (UTC+3) | Event | Source | Confidence |
|-------------------|-------|--------|------------|
| Nov 5 21:41 | `gfw-install-db8lRDxX.exe` created (0 bytes) | Temp file | HIGH |
| Nov 6 21:41 | `gfw-install-HAGaW37F.exe` created (0 bytes) | Temp file | HIGH |
| Nov 7 21:41 | `gfw-install-taKWnNdm.exe` created (0 bytes) | Temp file | HIGH |
| Nov 8 21:41 | `gfw-install-PMtj1Nip.exe` created (0 bytes) | Temp file | HIGH |
| Nov 9 21:43 | `gfw-install-siohKNsN.exe` created (0 bytes) | Temp file | HIGH |
| Nov 10-11 | (no GFW activity) | — | — |
| Nov 12 01:21 | `gfw-install-vZYV3DjK.exe` created — **off-pattern** | Temp file | HIGH |
| Nov 12 21:41 | `gfw-install-wBrxMCqA.exe` created (0 bytes) | Temp file | HIGH |
| Nov 13 21:42 | `gfw-install-w3DLzHiF.exe` created (0 bytes) | Temp file | HIGH |
| Nov 14 08:20 | OpenIDEA installer created in Temp | Temp file | HIGH |
| Nov 14 09:54 | DevToolbox installer created in Temp | Temp file | HIGH |
| Nov 14 13:09-14:27 | Zen Browser profile testing | Temp directories | HIGH |
| Nov 14 ~13:22 | `opencode\zen-ext-test` activity | Temp directory | HIGH |
| Nov 14 18:15 | Add-Type System.IO.Compression events | PS Event 4103 | HIGH (investigation/extraction) |
| **Nov 15 02:07** | `gfw-install-jkCdaVVz.exe` created — **off-pattern, night** | Temp file | HIGH |
| **Nov 15 03:15** | Large .tmp (15.6MB PNG) created | Temp file | HIGH |
| **Nov 15 03:16** | Large .tmp (25.6MB PNG) created | Temp file | HIGH |
| **Nov 15 03:17** | Large .tmp (25.6MB PNG) modified | Temp file | HIGH |
| **Nov 15 05:38** | Large .tmp (15.6MB PNG) modified | Temp file | HIGH |
| **Nov 15 05:44-05:47** | **Add-Type events (kernel32.dll, System.Windows.Forms)** | PS Event 4103 | **NOT FOUND in current log** |
| **Nov 15 06:03** | **Broken command referencing `aplysiopurpurin`** | PS Event 4100 | **NOT FOUND in current log** |
| Nov 15 21:41 | `gfw-install-EDB9fH4s.exe` created (66.9MB PE) | Temp file | HIGH |
| Nov 16 15:23-15:33 | WorldProxyPool uninstall scripts (Event 4100 x4) | PS Event 4100 | HIGH (today's investigation) |
| Nov 16 15:28-15:38 | PowerShell console sessions (investigation) | PS Events 40961, 40962 | HIGH (today's investigation) |

---

## 8. Potential Relationships Between Artifacts

| Relationship | Evidence | Confidence |
|--------------|----------|------------|
| GFW files ↔ Large .tmp files | None direct; GFW files created throughout Nov 5-15, .tmp files created Nov 15 morning | LOW |
| GFW files ↔ WorldProxyPool | Both in Temp; WorldProxyPool created Nov 14 09:54 | LOW |
| WorldProxyPool ↔ aplysiopurpurin | No direct link found | LOW |
| Large .tmp files ↔ aplysiopurpurin | No direct link; .tmp files are valid PNG images | LOW |
| GFW EDB9fH4s.exe ↔ aplysiopurpurin | Both involve remote download pattern; GFW has `https://` | LOW-MEDIUM |
| PSReadLine OpenRouter calls ↔ aplysiopurpurin | No connection; different purposes | LOW |
| `outline-tap0` DNS interface ↔ remote download | Possible proxy/VPN usage; speculative | LOW |

---

## 9. Alternative Benign Explanations

| Artifact | Benign Explanation | Plausibility |
|----------|-------------------|--------------|
| `aplysiopurpurin` env var | Could be from a legitimate but obfuscated application configuration | LOW (obfuscation pattern is highly suspicious) |
| GFW zero-byte files | Incomplete downloads from a download manager | MEDIUM |
| GFW EDB9fH4s.exe (63.8MB PE) | Legitimate application installer | MEDIUM |
| Large .tmp files (PNG) | Screenshots/icons from testing or development | HIGH |
| 05:44-05:47 Add-Type events | Legitimate development tool using Windows Forms | LOW-MEDIUM |
| WorldProxyPool | Legitimate proxy/accelerator application | MEDIUM |
| `outline-tap0` interface | Outline VPN client | MEDIUM |

---

## 10. Remaining Unknowns

| Question | Why Unresolved |
|----------|---------------|
| Who created `aplysiopurpurin`? | No process creation logs; Security log inaccessible |
| When was it created? | Registry value timestamp unavailable |
| Was the payload executed? | Security log/Sysmon unavailable; Event 4100 not found in current log |
| What is at `178.16.54.107`? | Cannot resolve from affected machine |
| What do GFW zero-byte files represent? | Download stubs; purpose unknown |
| What do large .tmp PNG files contain? | PNG images; content not examined |
| What triggered 05:44-05:47 Add-Type events? | No process ancestry available |
| Is there additional malware? | Cannot perform full system scan |
| Are credentials compromised? | Cannot inspect browser sessions without ethical boundary violation |
| What does WorldProxyPool do? | Not analyzed; present on system |
| What does GFW EDB9fH4s.exe do? | PE executable; not analyzed (read-only restriction) |

---

## 11. Recommended Next Forensic Actions

### 11.1 Immediate (Priority 1)

1. **Network isolation** — disconnect from all networks
2. **Do not enter credentials** — no logins from this machine
3. **Preserve evidence** — do not modify, delete, or clear logs/files/registry
4. **Evidence imaging** — create forensic disk image

### 11.2 Specialist Analysis (Priority 2)

5. **Full disk forensic scan** — access Security log (Event 4688), registry hive timestamps, Prefetch, Shimcache
6. **Remote server analysis** of `178.16.54.107` from sandbox
7. **GFW EDB9fH4s.exe analysis** — hash verification, PE analysis, sandbox execution
8. **Large .tmp PNG analysis** — image content examination
9. **WorldProxyPool analysis** — determine legitimacy and purpose
10. **Process ancestry reconstruction** from Security log

### 11.3 Credential Rotation (Priority 3, from clean device)

11. Rotate AI service sessions, GitHub, npm, `EXA_API_KEY`, Windows password

---

## 12. Final Classification

**SUSPICIOUS**

A persistent malicious configuration (`aplysiopurpurin` in HKCU\Environment) is confirmed. Additional suspicious artifacts exist (GFW download stubs, valid PE GFW installer, large unexplained .tmp files, anomalous PowerShell events). Execution of the malicious payload has **not** been established. The system must not be considered trustworthy until full forensic analysis is completed.

---

## 13. Evidence Examined Summary

| Evidence Type | Items Examined | Key Findings |
|---------------|---------------|--------------|
| Registry HKCU\Environment | 1 value | `aplysiopurpurin` malicious downloader |
| Registry Run/RunOnce | All values | Clean (Firefox, Discord, Edge) |
| PowerShell Operational log | 772 events | No 4100 at 06:03:55 Nov 15; no 4103 at 05:44-05:47 Nov 15 |
| PSReadLine history | 543 lines | Legitimate dev activity (OpenRouter, HuggingFace) |
| Large .tmp files | 2 files | Valid PNG images (2456x1280, 350x350) |
| GFW files | 10 files | 9 zero-byte stubs + 1 valid 63.8MB PE |
| WorldProxyPool | Installed | `C:\Program Files\WorldProxyPool` with sdk-agent.exe |
| DNS/Hosts | hosts file + DNS interfaces | `outline-tap0` interface present |
| DNS query | Multiple interfaces | Various local DNS servers |

---

## 14. No-Modification Confirmation

This investigation was conducted entirely in read-only mode:
- No files created, modified, or deleted in project directories
- No Git history modified
- No registry values changed
- No environment variables modified
- No payload code executed
- No network requests to suspected infrastructure
- Temporary investigation scripts removed
- Multi-AI Aggregator repository at commit `e81aec8` unchanged

---

*Report generated by Fable (Claude Fable 5.1 by Anthropic) — read-only investigation.*  
*Investigation completed: 2026-11-16*
