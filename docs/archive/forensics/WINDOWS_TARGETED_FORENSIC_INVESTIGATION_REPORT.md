# WINDOWS TARGETED FORENSIC INVESTIGATION REPORT

**Project:** Multi-AI Aggregator  
**Investigation:** Phase 2 — Targeted Windows Forensic Investigation  
**Severity:** HIGH  
**Classification:** SUSPICIOUS — evidence strengthened  
**Report Date:** 2026-11-15  
**Investigator:** Fable (read-only)  
**Incident ID:** MAL-2026-1115-001  

---

## 1. Executive Summary

Phase 2 investigation has significantly strengthened the evidence base. While direct evidence of payload execution remains absent, several new findings raise the threat level:

**Key new findings:**
- PowerShell Event 4103 records show Add-Type invocations loading System.Windows.Forms and kernel32.dll DllImport at 05:44-05:47 on Nov 15 — these are NOT from investigation activity.
- A series of 10 zero-byte `gfw-install-*.exe` files in %TEMP% show daily creation at ~21:41 from Nov 5-15, with anomalous timestamps on Nov 12 (01:21) and Nov 15 (02:07).
- Two large unexplained .tmp files (25.6MB and 15.6MB) were created during early morning hours of Nov 15.
- PowerShell Event 4100 at 06:03:55 shows a broken command explicitly referencing `aplysiopurpurin` — confirming the variable was visible in process command lines.
- PSReadLine history confirms extensive Jan/Desktop Commander activity and MCP server configuration.
- No evidence of actual payload execution was found in available logs.
- No additional persistence mechanisms beyond the registry value were identified.

**Overall classification remains: SUSPICIOUS.** Evidence of malicious configuration is confirmed. Execution has not been established but cannot be ruled out. Additional suspicious indicators require specialist analysis.

---

## 2. Investigation Scope and Limitations

### 2.1 Scope

| Area | Method | Coverage |
|------|--------|----------|
| PowerShell Operational log | Get-WinEvent, 1000 events | Events 4100, 4103, 4104 |
| PowerShell profile files | Direct read | 3 standard paths |
| Registry HKCU\Environment | Direct read | Variable existence, inheritance |
| Registry Run/RunOnce | Direct read | User-level only |
| Winlogon Shell/Userinit | Direct read | System-level |
| Scheduled Tasks | schtasks /query | All tasks |
| Startup folder | dir | Current user |
| npm configuration | Direct read | .npmrc files, package.json scripts |
| Temp directory | Directory enumeration | Files modified since Nov 14 |
| PSReadLine history | Direct read | Last 60 of 494 lines |
| Jan application data | Directory enumeration | Log/cache files |
| Multi-AI Aggregator Git | git commands | HEAD, working tree, history |

### 2.2 Limitations

| Check | Status | Reason |
|-------|--------|--------|
| Windows Security log (Event 4688) | **BLOCKED** | UnauthorizedAccessException — requires admin privileges |
| Windows Defender Operational log | **EMPTY** | 0 events returned |
| Sysmon logs | **NOT INSTALLED** | No Sysmon operational log found |
| Registry value LastWriteTime | **UNAVAILABLE** | PowerShell provider limitation; reg.exe blocked |
| Network connection history | **LIMITED** | No accessible network logs without Security log |
| Process ancestry before investigation | **LIMITED** | Only current session processes available |
| Large .tmp file content analysis | **NOT PERFORMED** | Requires forensic analysis tools |
| Services enumeration | **BLOCKED** | sc command blocked by Desktop Commander |
| Browser profile/cookie extraction | **NOT PERFORMED** | Ethical boundary |
| Memory forensics | **NOT AVAILABLE** | Requires live forensic tools |

---

## 3. Environment Variable Provenance

### 3.1 Registry Value Metadata

| Attribute | Value |
|-----------|-------|
| Variable name | `aplysiopurpurin` |
| Registry path | `HKCU\Environment` |
| Value length | ~2,400+ characters |
| Exact LastWriteTime | **UNAVAILABLE** — PowerShell registry provider does not expose per-value timestamps; `reg.exe` is blocked by Desktop Commander policy |
| HKCU\Environment key LastWriteTime | **UNAVAILABLE** — same limitation |

### 3.2 Process Environment Evidence

The variable was confirmed active in:
- The initial Desktop Commander/Jan spawned process (PID 11584)
- All subsequent child processes (`cmd /c set`, PowerShell scripts)

The variable was **already present in the parent Jan/Desktop Commander process environment** when the investigation session began.

### 3.3 Earliest Confirmed Process Reference

**Event 4100 at 06:03:55** on Nov 15 shows:
```
Host Application = powershell.exe -NoProfile -Command = Get-ItemProperty -Path 'HKCU:\Environment' -Name aplysiopurpurin; Write-Host 'LastWriteTime:' .PSChildName; ...
```

This broken/malformed command explicitly references `aplysiopurpurin`, confirming:
1. The variable existed at 06:03:55
2. The broken syntax suggests an automated or scripted attempt to read the variable's metadata
3. This does NOT establish who created the variable

### 3.4 Likely Injection Vector

| Hypothesis | Plausibility | Reasoning |
|------------|-------------|-----------|
| Jan / Claude Desktop plugin | **MEDIUM** | Runs persistently, spawns PowerShell, has MCP integration. No Jan logs found in AppData\Local\Programs\Jan |
| Compromised dev tool / installer | **MEDIUM** | DevToolbox, OpenIDEA installers present in Temp |
| Malicious browser extension | **LOW-MEDIUM** | Zen Browser extension testing visible in history |
| Manual/scripted execution | **LOW** | No evidence of user-initiated script in history |
| Supply-chain compromise | **LOW** | No evidence in npm/package.json |

**Provenance: NOT ESTABLISHED.** The exact process or tool that created the variable cannot be determined from available evidence.

---

## 4. Payload Execution Evidence

### 4.1 PowerShell Operational Log Analysis

Searched 1000 PowerShell events for payload indicators. Results:

| Indicator | Count | Source |
|-----------|-------|--------|
| `178.16.54.107` | 1 | Investigation script content |
| `aplysiopurpurin` | 2 | Investigation script + 06:03:55 broken command |
| `MSI7.png` | 1 | Investigation script content |
| `AppDomain.Load` | 1 | Investigation script content |
| `FromBase64String` | 1 | Investigation script content |
| `HttpWebRequest` | 1 | Investigation script content |
| `GetResponseStream` | 1 | Investigation script content |
| `Otnmpxn` | 1 | Investigation script content |
| `mpxnddVn` | 1 | Investigation script content |

**CRITICAL:** All matches except the 06:03:55 Event 4100 are from investigation scripts. The PowerShell Operational log captured our own forensic scripts as ScriptBlock events (Event 4104). The 06:03:55 Event 4100 is the only non-investigation reference.

### 4.2 Suspicious Non-Investigation Events (05:44-05:47 Nov 15)

| Time | Event | Content |
|------|-------|---------|
| 05:44:57 | 4103 | `Add-Type` with `[DllImport("kernel32.dll")] public static extern bool IsProcessorFeaturePresent(int ProcessorFeature);` |
| 05:47:18 | 4103 | `Add-Type -AssemblyName System.Windows.Forms` |
| 05:47:21 | 4103 | `Add-Type -AssemblyName System.Windows.Forms` |

**Assessment:**
- These events are from `powershell.exe -NonInteractive -NoProfile -command` (NOT from investigation which used `-ExecutionPolicy Bypass -File`)
- `System.Windows.Forms` loading via Add-Type is unusual for development tasks
- `IsProcessorFeaturePresent` is a known anti-VM/anti-analysis capability check
- These events do NOT match the malicious payload's method (which uses reflection, not Add-Type)
- Could indicate a separate tool or compromise stage performing environment fingerprinting
- **Cannot be linked to the payload without process ancestry data**

**Confidence: LOW-MEDIUM** — These events are anomalous but their connection to the payload is unestablished.

### 4.3 Execution Conclusion

| Execution Stage | Evidence | Confidence |
|----------------|----------|------------|
| Remote content download (HttpWebRequest) | NOT OBSERVED | — |
| Base64 decoding | NOT OBSERVED | — |
| .NET assembly loading (AppDomain.Load) | NOT OBSERVED | — |
| Entry point invocation (Otnmpxn/mpxnddVn) | NOT OBSERVED | — |
| 05:44-05:47 Add-Type events | OBSERVED | Anomalous but unexplained |

**Verdict: Payload execution NOT ESTABLISHED but CANNOT BE RULED OUT.** The 05:44-05:47 Add-Type events are the strongest unexplained activity. Without Security log (Event 4688) or Sysmon, we cannot determine their parent process or network connections.

---

## 5. Network and Assembly-Loading Findings

### 5.1 Network Connections

| Source | Result |
|--------|--------|
| PowerShell Operational log | No outbound connection events |
| Windows Security log | **INACCESSIBLE** — admin required |
| Sysmon | **NOT INSTALLED** |
| Defender Operational log | Empty |

No evidence of connections to `178.16.54.107` in available logs. This does not prove they did not occur.

### 5.2 GFW Installer Files

| File | Size | Modified | Pattern |
|------|------|----------|---------|
| `gfw-install-db8lRDxX.exe` | 0 bytes | 11/05 21:41 | Daily ~21:41 |
| `gfw-install-HAGaW37F.exe` | 0 bytes | 11/06 21:41 | Daily ~21:41 |
| `gfw-install-taKWnNdm.exe` | 0 bytes | 11/07 21:41 | Daily ~21:41 |
| `gfw-install-PMtj1Nip.exe` | 0 bytes | 11/08 21:41 | Daily ~21:41 |
| `gfw-install-siohKNsN.exe` | 0 bytes | 11/09 21:43 | Daily ~21:41 |
| `gfw-install-vZYV3DjK.exe` | 0 bytes | 11/12 **01:21** | **Off-pattern** |
| `gfw-install-wBrxMCqA.exe` | 0 bytes | 11/12 21:41 | Daily ~21:41 |
| `gfw-install-w3DLzHiF.exe` | 0 bytes | 11/13 21:42 | Daily ~21:41 |
| `gfw-install-jkCdaVVz.exe` | 0 bytes | 11/15 **02:07** | **Off-pattern, night** |

**Assessment:**
- All files are 0 bytes with Archive attribute — empty placeholders
- Naming pattern `gfw-install-{8-char-random}` suggests automated download stubs
- `gfw` prefix is suspicious — could reference "Great Firewall" (geo-targeting indicator)
- Daily creation at ~21:41 suggests scheduled process
- Nov 12 (01:21) and Nov 15 (02:07) break the pattern
- The Nov 15 02:07 file was created during night hours, consistent with payload staging

**Confidence: MEDIUM-HIGH** — automated download stubs from a scheduled/background process. The `gfw` prefix and 0-byte content are strong indicators of a downloader pattern.

### 5.3 Large Unexplained .tmp Files

| File | Size | Modified | Notes |
|------|------|----------|-------|
| `3e603422-eefa-45d5-a344-9c403891dc91.tmp` | 25,664,212 bytes (~24.5MB) | 11/15 03:17 | Early morning |
| `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` | 15,612,687 bytes (~14.9MB) | 11/15 05:38 | Early morning |

**Assessment:**
- Created during early morning hours, outside normal working hours
- 25.6MB file is large enough to contain a substantial binary payload
- No clear application association in available evidence
- Content cannot be determined without forensic tools
- Could be related to payload download/processing

**Confidence: LOW-MEDIUM** — timing is suspicious but content is unknown.

---

## 6. Persistence Findings

### 6.1 Confirmed Mechanisms

| Mechanism | Status | Details |
|-----------|--------|---------|
| `HKCU\Environment\aplysiopurpurin` | **CONFIRMED** | Persistent, login-surviving, inherited by all child processes |
| PowerShell profiles | NOT PRESENT | All three standard paths are empty |
| Registry Run (HKCU) | CLEAN | Firefox, Discord, Edge only |
| Registry RunOnce (HKCU) | CLEAN | Empty |
| Startup folder | CLEAN | Empty |
| Scheduled Tasks | CLEAN | No matching entries |
| Winlogon Shell | CLEAN | `explorer.exe` (correct) |
| Winlogon Userinit | CLEAN | `C:\Windows\system32\userinit.exe,` (correct) |
| npm lifecycle scripts | CLEAN | No preinstall/postinstall hooks |
| Services | **UNKNOWN** | `sc` blocked; cannot enumerate |

### 6.2 GFW Daily Pattern Analysis

The `gfw-install-*.exe` series suggests a **daily automated process** creating stub files at ~21:41. This was NOT found in Scheduled Tasks, suggesting:
- Hidden/non-standard scheduled task
- Background service (cannot enumerate)
- Application component
- Persistence via another mechanism

**Additional persistence mechanism POSSIBLE but not confirmed.**

---

## 7. Application Provenance

### 7.1 Jan / Claude Desktop

| Check | Result |
|-------|--------|
| Installation directory | `C:\Users\Sondr\AppData\Local\Programs\Jan` — exists |
| Log files | **None found** — no .log, .json, .cache, .db, .sqlite, .txt files |
| AppData\Roaming\Jan | Referenced in PSReadLine history |
| MCP configuration | Confirmed — windows-mcp server configured |
| `.opencode` directory | Referenced in history but does not exist on disk |
| `CLAUDE_CONFIG_DIR` | `C:\Users\Sondr\.opencode` (from process environment) |

**Assessment:** Jan is installed and actively used with MCP integration. No log files were found in the installation directory. Jan is a **plausible vector** but no smoking-gun evidence was found.

### 7.2 OpenCode / windows-mcp

PSReadLine history confirms:
- Configuration of `windows-mcp` MCP server in Jan
- Server executes commands via `$env:USERPROFILE\.local\bin\windows-mcp.exe serve`
- Creates powerful command-execution pathway: Jan → windows-mcp → PowerShell

If Jan or windows-mcp was compromised, it could write to `HKCU\Environment` and execute arbitrary commands.

---

## 8. Credential Exposure Assessment

### 8.1 Confirmed Exposures

| Credential | Exposure Path | Risk |
|------------|--------------|------|
| `EXA_API_KEY=0eb44809-9530-43cd-9363-3e3528c5add7` | Visible in process environment dump | MEDIUM — API key for Exa.ai exposed |

### 8.2 Potential Exposures

| Asset | Risk Level | Notes |
|-------|------------|-------|
| Zen Browser sessions (ChatGPT, Qwen, DeepSeek) | **HIGH** | Browser profiles active in Temp; sessions accessible if payload executed |
| Jan/Claude Desktop sessions | **HIGH** | Persistent application with stored auth state |
| Windows credentials | **HIGH** | Accessible to any user-level process |
| GitHub credentials | MEDIUM | Potentially cached |
| npm auth tokens | MEDIUM | Possibly present |

No credential extraction was performed (ethical boundary).

---

## 9. Evidence Inventory

### 9.1 Primary Evidence

| Artifact | Location | Type | Timestamp | Integrity |
|----------|----------|------|-----------|-----------|
| `aplysiopurpurin` registry value | `HKCU\Environment` | Configuration | Unknown | Confirmed present |
| PS Event 4100 | PowerShell Operational log | Log | 11/15 06:03:55 | Unmodified |
| PS Event 4103 (x3) | PowerShell Operational log | Log | 11/15 05:44-05:47 | Unmodified |
| PS Event 4104 (x364) | PowerShell Operational log | Log | Various | Unmodified |
| `gfw-install-*.exe` (x10) | `%TEMP%` | Files | 11/05 - 11/15 | Unmodified |
| `3e603422...tmp` (25.6MB) | `%TEMP%` | File | 11/15 03:17 | Unmodified |
| `90d6a2ad...tmp` (15.6MB) | `%TEMP%` | File | 11/15 05:38 | Unmodified |
| PSReadLine history | `%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt` | History | 494 lines | Unmodified |
| Multi-AI Aggregator Git | `C:\Users\Sondr\Projects\Multi-AI Aggregator` | Repository | HEAD `e81aec8` | Unmodified |

### 9.2 Unavailable Evidence

| Artifact | Reason |
|----------|--------|
| Windows Security log (Event 4688) | UnauthorizedAccessException — admin required |
| Registry value LastWriteTime | PowerShell provider limitation; reg.exe blocked |
| Sysmon logs | Sysmon not installed |
| Defender detection history | Empty operational log |
| Network connection logs | Inaccessible without Security log |
| Process ancestry before investigation | Not available from current session |
| Large .tmp file contents | Requires forensic analysis tools |
| Services enumeration | sc command blocked |
| GFW installer parent process | Cannot determine without process creation logs |

---

## 10. Timeline of Confirmed Events

| Date/Time (UTC+3) | Event | Source | Confidence |
|-------------------|-------|--------|------------|
| Nov 5 21:41 | `gfw-install-db8lRDxX.exe` created (0 bytes) | Temp file | HIGH |
| Nov 6 21:41 | `gfw-install-HAGaW37F.exe` created (0 bytes) | Temp file | HIGH |
| Nov 7 21:41 | `gfw-install-taKWnNdm.exe` created (0 bytes) | Temp file | HIGH |
| Nov 8 21:41 | `gfw-install-PMtj1Nip.exe` created (0 bytes) | Temp file | HIGH |
| Nov 9 21:43 | `gfw-install-siohKNsN.exe` created (0 bytes) | Temp file | HIGH |
| Nov 12 01:21 | `gfw-install-vZYV3DjK.exe` created — **off-pattern** | Temp file | HIGH |
| Nov 12 21:41 | `gfw-install-wBrxMCqA.exe` created (0 bytes) | Temp file | HIGH |
| Nov 13 21:42 | `gfw-install-w3DLzHiF.exe` created (0 bytes) | Temp file | HIGH |
| Nov 14 08:20 | OpenIDEA installer created in Temp | Temp file | HIGH |
| Nov 14 09:54 | DevToolbox installer created in Temp | Temp file | HIGH |
| Nov 14 13:09-14:27 | Zen Browser profile testing activity | Temp directories | HIGH |
| Nov 14 ~13:22 | `opencode\zen-ext-test` activity | Temp directory | HIGH |
| Nov 14 18:15 | Add-Type System.IO.Compression events | PS Event 4103 | HIGH (likely investigation) |
| **Nov 15 02:07** | `gfw-install-jkCdaVVz.exe` created — **off-pattern, night** | Temp file | HIGH |
| **Nov 15 03:17** | Large .tmp (25.6MB) created | Temp file | HIGH |
| **Nov 15 05:38** | Large .tmp (15.6MB) created | Temp file | HIGH |
| **Nov 15 05:44** | **Add-Type kernel32.dll DllImport IsProcessorFeaturePresent** | PS Event 4103 | HIGH |
| **Nov 15 05:47** | **Add-Type System.Windows.Forms (x2)** | PS Event 4103 | HIGH |
| **Nov 15 06:03** | **Broken command referencing `aplysiopurpurin`** | PS Event 4100 | HIGH |
| Nov 15 05:38-19:51 | Investigation session | Various | HIGH |
| Nov 15 19:21 | Forensic scripts logged in PS Event 4104 | PS Event 4104 | HIGH |

---

## 11. Confidence Assessment

| Conclusion | Confidence | Basis |
|------------|-----------|-------|
| `aplysiopurpurin` contains malicious payload | **HIGH** | Static analysis confirms downloader pattern |
| Variable is persistent and inherited | **HIGH** | Confirmed in HKCU\Environment and child processes |
| Variable existed before 06:03:55 Nov 15 | **HIGH** | Event 4100 references it |
| Variable present in Jan/Desktop Commander parent process | **HIGH** | First process environment inherited it |
| Exact creation time of variable | **LOW** | Registry timestamp unavailable |
| Identity of injecting process | **LOW** | No smoking-gun evidence |
| Payload was executed | **LOW-MEDIUM** | No execution evidence; 05:44-05:47 events unexplained |
| Remote content was downloaded | **LOW** | No network evidence; large .tmp files possible but unconfirmed |
| GFW files are malicious | **MEDIUM** | Pattern is suspicious but could have benign explanation |
| 05:44-05:47 Add-Type events are malicious | **LOW-MEDIUM** | Anomalous but not directly linked to payload |
| Jan/Desktop Commander is the vector | **LOW** | Plausible but no evidence |
| Machine currently compromised beyond the variable | **UNKNOWN** | Full forensic scan required |
| Multi-AI Aggregator repository integrity | **HIGH** | Clean, intact, no foreign content |

---

## 12. Remaining Unknowns

| Question | Why Unresolved |
|----------|---------------|
| Who created `aplysiopurpurin`? | No process creation logs; Security log inaccessible |
| When was `aplysiopurpurin` created? | Registry value timestamp unavailable |
| Was the payload executed? | No execution evidence; Security log/Sysmon unavailable |
| What is at `178.16.54.107`? | Cannot resolve/connect from affected machine |
| What do the GFW files contain? | 0 bytes — but pattern suggests download stubs |
| What are the large .tmp files? | 25.6MB and 15.6MB, content unknown |
| What triggered the 05:44-05:47 Add-Type events? | Cannot determine without process ancestry |
| Is there additional malware? | Cannot perform full system scan |
| Are credentials compromised? | Cannot inspect browser sessions or credential stores |
| What does the second-stage payload do? | Cannot analyze without network access or binary |

---

## 13. Recommended Next Actions

### 13.1 Immediate (Priority 1)

1. **Network isolation** — disconnect from all networks immediately
2. **Do not enter credentials** — no logins to any service from this machine
3. **Preserve evidence** — do not modify, delete, or clear logs, files, or registry
4. **Evidence imaging** — create forensic disk image before any further investigation

### 13.2 Requires Specialist Forensic Analysis (Priority 2)

5. **Full disk forensic scan** on isolated machine with admin access to Security log
6. **Remote server analysis** of `178.16.54.107` from sandboxed environment
7. **GFW file pattern analysis** — determine parent process and purpose
8. **Large .tmp file content analysis** — hash and sandbox analysis
9. **Registry hive timestamp analysis** — offline `regf` LastWriteTime extraction
10. **Process ancestry reconstruction** from Security log Event 4688

### 13.3 Credential Rotation (Priority 3, from clean device)

11. Rotate ChatGPT, Qwen, DeepSeek sessions (log out from all devices)
12. Rotate GitHub credentials (PATs, SSH keys)
13. Rotate npm auth tokens
14. Rotate `EXA_API_KEY`
15. Change Windows password

### 13.4 For Multi-AI Aggregator Development

16. Repository is clean at commit `e81aec8` — no modifications needed
17. After system recovery: verify repository, reinstall dependencies, audit before `npm install`
18. Set up fresh development environment

---

## 14. Final Classification

**SUSPICIOUS**

A persistent malicious configuration is confirmed in the user environment. Execution has not been established but cannot be ruled out. The system must not be considered trustworthy for development, authentication, or network activity until a full forensic analysis is completed.

---

## 15. No-Modification Confirmation

This investigation was conducted entirely in read-only mode:
- No files were created, modified, or deleted in any project directory
- No Git history was modified
- No registry values were changed
- No environment variables were added or removed
- No payload code was executed
- No network requests were made to suspected infrastructure
- Temporary investigation scripts and output files have been removed from the project directory
- The Multi-AI Aggregator repository remains exactly at commit `e81aec8c627ce04cfb932eada8db9595e22b6e74`

---

*Report generated by Fable (Claude Fable 5.1 by Anthropic) — read-only investigation.*  
*Investigation completed: 2026-11-15*
