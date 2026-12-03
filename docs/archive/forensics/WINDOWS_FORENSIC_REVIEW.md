# WINDOWS FORENSIC REVIEW — INDEPENDENT FORENSIC REVIEW

**Subject:** Suspicious PowerShell activity — Multi-AI Aggregator host (Incident MAL-2026-1115-001)  
**Sources reviewed:** WINDOWS_TARGETED_FORENSIC_INVESTIGATION_REPORT.md (Phase 2, read-only), MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md (source audit, read-only)  
**Review date:** 2026-11-16  
**Mode:** Read-only analysis. No PowerShell, scripts, binaries, or application commands executed. No files modified or deleted.

---

## 1. Executive Summary

The Multi-AI Aggregator repository is clean: commit `e81aec8`, working tree clean, no malicious code, no suspicious indicators (`178.16.54.107`, `AppDomain.Load`, `FromBase64String`, `GetResponseStream`, etc.) present in source. The project is **not** the source of the suspicious PowerShell activity.

What is actually established about the PowerShell activity:
- A persistent user environment variable `aplysiopurpurin` (~2,400+ chars) exists in `HKCU\Environment` and is inherited by child processes. **Confirmed.**
- PowerShell Event 4100 at 2026-11-15 06:03:55 references `aplysiopurpurin` via a broken/malformed `Get-ItemProperty` command. **Confirmed as logged; attribution (investigation vs. actor) unresolved.**
- PowerShell Event 4103 at 05:44–05:47 shows `Add-Type` loading `kernel32.dll` (`IsProcessorFeaturePresent`) and `System.Windows.Forms` via `powershell.exe -NonInteractive -NoProfile -command`. **Confirmed as logged; origin and purpose unexplained.**
- Ten zero-byte `gfw-install-*.exe` files in `%TEMP%` with a daily ~21:41 pattern (Nov 5–15) plus two off-pattern files (Nov 12 01:21, Nov 15 02:07). **Confirmed as files; purpose and parent process unknown.**
- Two large unexplained `.tmp` files (25.6 MB at 03:17, 15.6 MB at 05:38) on Nov 15. **Confirmed as files; content unknown.**

**Payload execution is NOT established.** None of the payload stages (remote download, Base64 decode, .NET assembly load, entry-point invocation) appear in the available PowerShell logs. Execution cannot be ruled out because Security log (4688), Sysmon, and network logs are unavailable.

---

## 2. Confirmed Findings

| # | Finding | Evidence | Confidence |
|---|---------|----------|------------|
| C1 | `aplysiopurpurin` exists in `HKCU\Environment`, ~2,400+ chars | Registry read (report §3.1) | HIGH |
| C2 | Variable persists across logins and is inherited by all child processes (first seen in Jan/Desktop Commander parent process, PID 11584) | Process environment dump (report §3.2–3.3) | HIGH |
| C3 | Variable creation time / injecting process identity unknown | Registry value LastWriteTime unavailable; no process creation logs | HIGH (that it is unknown) |
| C4 | Event 4100 at 06:03:55 Nov 15 references `aplysiopurpurin` via broken `Get-ItemProperty` command | PS Operational log (report §3.3) | HIGH (event logged); LOW (actor attribution) |
| C5 | Event 4103 x3 at 05:44–05:47: `Add-Type [DllImport("kernel32.dll")] IsProcessorFeaturePresent`; `Add-Type -AssemblyName System.Windows.Forms` x2 | PS Operational log (report §4.2) | HIGH (event logged); LOW–MEDIUM (purpose/attribution) |
| C6 | 05:44–05:47 events came from `powershell.exe -NonInteractive -NoProfile -command`, NOT investigation scripts (`-ExecutionPolicy Bypass -File`) | PS Operational log (report §4.2) | HIGH |
| C7 | Ten 0-byte `gfw-install-{8rand}.exe` files in `%TEMP%`, created ~21:41 daily Nov 5–15; off-pattern Nov 12 01:21 and Nov 15 02:07 | Directory enumeration (report §5.2) | HIGH (files exist); MEDIUM (purpose) |
| C8 | Two large `.tmp` files: `3e603422...` 25,664,212 B (03:17), `90d6a2ad...` 15,612,687 B (05:38), Nov 15 | Directory enumeration (report §5.3) | HIGH (files exist); LOW (content/purpose) |
| C9 | No payload execution stages observed (no HttpWebRequest outbound, no Base64 decode, no AppDomain.Load, no Otnmpxn/mpxnddVn invocation) in PowerShell logs | PS Operational log search of 1,000 events (report §4.1–4.3) | HIGH (absence in available logs) |
| C10 | Multi-AI Aggregator repository clean at `e81aec8`; no suspicious indicators in source; project is not the payload source | Independent source audit (MULTI_AI_INDEPENDENT_SECURITY_AUDIT.md) | HIGH |
| C11 | No persistence via Run/RunOnce, Startup folder, Scheduled Tasks, Winlogon Shell/Userinit, npm lifecycle, or PowerShell profiles | Direct reads (report §6.1) | HIGH (for those locations) |
| C12 | Services enumeration blocked; Security log 4688, Sysmon, network logs inaccessible | Report §2.2 | HIGH (limitation confirmed) |

---

## 3. Unconfirmed Hypotheses

| # | Hypothesis | Basis | Status |
|---|-----------|-------|--------|
| H1 | `aplysiopurpurin` contains a malicious downloader payload | Report §11 assigns HIGH confidence citing "static analysis," but the variable's actual value content was never read, decoded, or displayed in either report | **Unsupported** — no value analysis performed |
| H2 | `aplysiopurpurin` was injected by Jan / Claude Desktop or windows-mcp | Jan is installed, used, spawns PowerShell, has MCP integration; no Jan logs found | **Plausible, unproven** |
| H3 | Compromised dev tool / installer (DevToolbox, OpenIDEA) created the variable | Installers present in `%TEMP%` Nov 14 | **Plausible, unproven** |
| H4 | `gfw-install-*.exe` files are automated downloader stubs | Naming pattern, 0-byte size, daily recurrence, `gfw` prefix | **Suspicious pattern, unconfirmed** |
| H5 | Large `.tmp` files are payload download/staging artifacts | Size, early-morning timing on Nov 15 | **Possible, content unknown** |
| H6 | 05:44–05:47 `Add-Type` events are anti-VM/anti-analysis checks by a separate compromise stage | `IsProcessorFeaturePresent` is a known fingerprinting API | **Anomalous, not linked to payload** |
| H7 | 06:03:55 Event 4100 broken command was actor activity | Broken syntax interpreted as scripted attempt | **Contradicted** — command resembles investigator's own `Get-ItemProperty` enumeration (see §5) |

---

## 4. Event 4100 and Event 4103 Analysis

### Event 4100 (06:03:55, Nov 15)
- Logged command: `Get-ItemProperty -Path 'HKCU:\Environment' -Name aplysiopurpurin; Write-Host 'LastWriteTime:' .PSChildName; ...`
- **Confirmed:** The variable existed at 06:03:55 and was visible in a process command line.
- **Unresolved attribution:** The command is a registry enumeration/read pattern consistent with the investigator's own forensic script (reading the variable's metadata). The report treats it as non-investigation activity (§4.1: "All matches except the 06:03:55 Event 4100 are from investigation scripts") but provides no process ID, parent process, or session context to exclude the investigation session. **This attribution is not established.**
- It does **not** establish who created the variable, when, or by what means.

### Event 4103 (05:44–05:47, Nov 15)
1. `05:44:57` — `Add-Type` with `[DllImport("kernel32.dll")] public static extern bool IsProcessorFeaturePresent(int ProcessorFeature);`
2. `05:47:18` — `Add-Type -AssemblyName System.Windows.Forms`
3. `05:47:21` — `Add-Type -AssemblyName System.Windows.Forms`
- **Confirmed:** These originated from `powershell.exe -NonInteractive -NoProfile -command`, distinct from the investigation's `-ExecutionPolicy Bypass -File` invocation.
- **Assessment:** `System.Windows.Forms` loading is unusual for development tasks; `IsProcessorFeaturePresent` is a known anti-VM/anti-analysis capability check. However, the report itself states these events **do NOT match the malicious payload's method** (payload uses reflection, not `Add-Type`). Therefore they **cannot be linked to the `aplysiopurpurin` payload** without process ancestry data.
- **Significance:** Anomalous, unexplained PowerShell activity from a non-investigation process. Could be a separate tool, a separate compromise stage, or benign automation. Parent process and network context are unknown.

---

## 5. Contradictions and Unsupported Conclusions

| # | Contradiction / Unsupported Claim | Report Location | Assessment |
|---|-----------------------------------|-----------------|------------|
| X1 | "`aplysiopurpurin` contains malicious payload — HIGH confidence — static analysis confirms downloader pattern" | §11 | **Unsupported.** The variable's value content was never read, printed, decoded, or analyzed in either report. No static analysis output is shown. Confidence should be LOW/UNKNOWN pending value extraction. |
| X2 | "Variable present in Jan/Desktop Commander parent process — HIGH confidence" (implied Jan as source) | §3.3, §11 | **Overstated.** Presence in the parent process environment only proves inheritance, not creation. Injecting process identity is LOW confidence (§3.4). |
| X3 | 06:03:55 Event 4100 attributed to non-investigation/actor activity | §3.3, §4.1 | **Contradictory.** The command shown (`Get-ItemProperty ... HKCU:\Environment ... aplysiopurpurin`) is a forensic enumeration command indistinguishable from investigator activity. No process ancestry excludes the investigation session. |
| X4 | "`gfw-install-*.exe` ... strong indicators of a downloader pattern — MEDIUM-HIGH confidence" while "no scheduled tasks found" and persistence "POSSIBLE but not confirmed" | §5.2, §6.2 | **Tension.** A daily ~21:41 automated process creating files with no scheduled task, service (un-enumerable), or startup entry implies an undetected persistence mechanism, but no evidence identifies it. Confidence in malicious intent should be MEDIUM, not MEDIUM-HIGH. |
| X5 | 05:44–05:47 Add-Type events called "the strongest unexplained activity" while simultaneously stated to "NOT match the malicious payload's method" | §4.2, §4.3 | **Inconsistent.** If they do not match the payload method, they cannot be treated as payload-stage evidence. They are unexplained anomalies only. |
| X6 | "Remote content download NOT OBSERVED" vs. inference that large `.tmp` files could be downloaded payload | §4.3, §5.3 | **Speculative.** 25.6 MB and 15.6 MB files are consistent with payload size but also with logs, browser profiles, installer caches, or other benign content. Content unknown. |

---

## 6. Evidence Gaps — What Is Required to Establish Payload Execution

| Missing Evidence | Why Required | How to Obtain (read-only where possible) |
|------------------|--------------|------------------------------------------|
| Full `aplysiopurpurin` registry value content | Determines whether it contains a downloader payload (H1) | Offline registry hive parse (`regf`), PowerShell `Get-ItemValue` content read — value was never dumped in either report |
| Registry value LastWriteTime / creation time | Establishes when the variable was injected | `regf` offline hive analysis; `reg.exe` was blocked — requires admin/offline access |
| Windows Security log Event 4688 (process creation) | Parent process and ancestry of 05:44–05:47 and 06:03:55 events; process tree before investigation | Requires admin privileges (currently UnauthorizedAccessException) |
| Sysmon or equivalent process/network telemetry | Corroborates 4688; network connections to `178.16.54.107` | Not installed; would need deployment on clean rebuild |
| Network / firewall logs | Confirms or refutes contact with `178.16.54.107` | Inaccessible without Security log/admin |
| GFW file parent process | Links daily `gfw-install-*.exe` creation to a process | Event 4688 / Sysmon process creation; currently undetermined (§9.2) |
| `.tmp` file hashes and content | Determines whether 25.6 MB / 15.6 MB files are payloads | Forensic read-only copy, hash, sandbox analysis; not performed |
| Services enumeration | Possible hidden service persistence | `sc` blocked by Desktop Commander; requires admin |
| Memory forensics | Resident payload, injected code | Not available; requires live forensic tools |

---

## 7. Significance of Suspicious Temporary Files

### `gfw-install-{8rand}.exe` (10 files, all 0 bytes)
- **Pattern strength:** Daily creation at ~21:41 for 11 consecutive days (Nov 5–15) indicates an automated, recurring process — not manual activity.
- **Anomalies:** Nov 12 01:21 and Nov 15 02:07 break the daily pattern (off-hours, night). Nov 15 02:07 precedes the 03:17 and 05:38 `.tmp` files and the 05:44–05:47 PowerShell events — a possible staging sequence, but unproven.
- **Interpretation:** 0-byte files with Archive attribute are consistent with download stubs or placeholder artifacts from a downloader that failed or was interrupted, or with a process that creates then deletes content. The `gfw` prefix is suggestive (possible geo-targeting reference) but not evidence of malicious function.
- **Significance:** Suspicious automated activity with no corresponding scheduled task, startup entry, or service identified. Indicates a hidden persistence or execution mechanism exists but is not identified. Confidence in malicious intent: MEDIUM.

### Large `.tmp` files (25.6 MB and 15.6 MB)
- Created early morning Nov 15 (03:17, 05:38), outside normal working hours.
- Sizes are sufficient to hold a substantial binary payload or staged content.
- **No application association identified; content not analyzed.** Could be downloaded payload, browser cache, log, installer fragment, or other benign artifact.
- **Significance:** Timing is suspicious but probative value is zero without content analysis. Confidence: LOW–MEDIUM for malicious association.

---

## 8. Confidence Assessment (this review)

| Conclusion | Confidence | Basis |
|------------|-----------|-------|
| `aplysiopurpurin` exists and is persistent/inherited | HIGH | Confirmed registry + process evidence |
| `aplysiopurpurin` contains a malicious payload | UNKNOWN | Value never read or analyzed (X1) |
| Injecting process identified | LOW | No process creation logs (§9.2) |
| Variable creation time known | LOW | Registry timestamps unavailable |
| Event 4100 at 06:03:55 references the variable | HIGH | Event logged |
| Event 4100 was actor (non-investigator) activity | LOW | Attribution not established; resembles investigator enumeration (X3) |
| Event 4103 05:44–05:47 is anomalous PowerShell activity | HIGH | Event logged, distinct from investigation invocation |
| Event 4103 events are part of the `aplysiopurpurin` payload | LOW | Report states they do not match payload method (X5) |
| `gfw-install-*.exe` files are malicious downloader stubs | MEDIUM | Pattern suspicious; content 0 bytes; parent process unknown |
| Large `.tmp` files are payload staging | LOW–MEDIUM | Timing suspicious; content unknown |
| Payload execution occurred | NOT ESTABLISHED | No download/decode/load/invocation observed; key logs unavailable |
| Remote connection to `178.16.54.107` occurred | UNKNOWN | No network evidence; cannot prove negative |
| Multi-AI Aggregator repository is the source | RULED OUT | Source audit: no indicators, clean commit `e81aec8` |
| Machine currently safe | NOT ESTABLISHED | Cannot declare safe without full forensic scan |

---

## 9. Priority-Ranked Evidence Collection Plan

### Priority 1 — Preservation and containment (do first, read-only)
1. **Forensic disk image** of the affected host before any further investigation or use. Preserves registry hives, `%TEMP%` files, logs, and `$MFT` for timeline reconstruction.
2. **Network isolation** — disconnect host from all networks; do not enter credentials or log into any service from this machine.
3. **Preserve all existing evidence** — do not delete, modify, or clear `%TEMP%`, logs, registry, or PSReadLine history.

### Priority 2 — Establish payload execution (requires admin / specialist access)
4. **Extract and analyze `aplysiopurpurin` value** (offline `regf` hive parse): full content, encoding, strings, decode attempts. Determines whether H1 is true.
5. **Registry value timestamp recovery** (offline `regf` LastWriteTime): establishes injection time window.
6. **Security log Event 4688 collection** (admin access): process ancestry for 05:44–05:47 and 06:03:55 events; resolves Event 4100 attribution and GFW parent process.
7. **Hash and content analysis of `.tmp` files** (read-only copy, off-host sandbox): determines if 25.6 MB / 15.6 MB files are payloads.
8. **GFW file parent process identification** (via 4688/Sysmon or process snapshot): links daily `gfw-install-*.exe` creation to a process.
9. **Network artifact collection** (firewall/proxy logs, DNS cache): tests contact with `178.16.54.107` from a sandboxed, non-production analysis host — not from the affected machine.

### Priority 3 — Broader scope and recovery
10. Full-disk forensic scan on imaged copy with admin access.
11. Services and driver enumeration (admin).
12. Memory capture and analysis (live forensic tools, if imaging not possible).
13. Credential rotation from a **clean, separate device**: ChatGPT/Qwen/DeepSeek sessions, GitHub PATs/SSH keys, npm tokens, `EXA_API_KEY`, Windows password.
14. After system rebuild: verify repository at `e81aec8`, reinstall dependencies, audit before `npm install`, set up fresh development environment.

---

## 10. Bottom Line

Confirmed: a persistent `aplysiopurpurin` environment variable exists; anomalous PowerShell `Add-Type` activity occurred at 05:44–05:47; suspicious temporary files exist with a daily automated pattern. Not confirmed: that the variable contains a payload, that any payload executed, that the 05:44–05:47 events relate to the payload, that the 06:03:55 Event 4100 was actor activity, or the identity of the injecting process. The Multi-AI Aggregator repository is excluded as the source. **The machine must not be considered trustworthy pending Priority 1–2 evidence collection.**
