# PHASE 4 — ARTIFACT HASHES

**Incident:** MAL-2026-1115-001  
**Date:** 2026-11-16  
**Mode:** Read-only. Hashes below were computed in Phase 3 (`_p3_out.txt`) and carried forward. No new hashes were computed in Phase 4 due to directory restriction.

---

## 1. Confirmed Hashes

| Artifact | Size (bytes) | SHA-256 | SHA-512 | Status |
|----------|-------------|---------|---------|--------|
| `3e603422-eefa-45d5-a344-9c403891dc91.tmp` | 25,664,212 | `5036B41E2923E13F198475DFDE1CECD21397BF3E0166E8F33EF3F0D829DFBEE2` | **NOT COMPUTED** | Confirmed |
| `90d6a2ad-b7c4-4087-8fe8-838eea693998.tmp` | 15,612,687 | `D61097ECD252A15FDB213F94A67F66099351298473C5C36412AE04B17D3B0F05` | **NOT COMPUTED** | Confirmed |
| `gfw-install-EDB9fH4s.exe` | 66,870,448 | **NOT COMPUTED** | **NOT COMPUTED** | **BLOCKED** — file read denied in Phase 4 |
| `gfw-install-db8lRDxX.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-HAGaW37F.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-taKWnNdm.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-PMtj1Nip.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-siohKNsN.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-vZYV3DjK.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-wBrxMCqA.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-w3DLzHiF.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `gfw-install-jkCdaVVz.exe` | 0 | n/a (empty) | n/a (empty) | Confirmed (0 bytes) |
| `HKCU\Environment\aplysiopurpurin` | ~2,400+ chars | **NOT COMPUTED** | **NOT COMPUTED** | **BLOCKED** — value not readable |

---

## 2. Required Hash Computations (Phase 5)

| Artifact | Hashes Needed | Tool | Location |
|----------|--------------|------|----------|
| `gfw-install-EDB9fH4s.exe` | SHA-256, SHA-512, MD5 | `certutil -hashfile` or PowerShell `[System.Security.Cryptography.SHA256]::Create()` | Forensic copy in investigation directory |
| `3e603422...tmp` | SHA-512 (SHA-256 already computed) | Same | Forensic copy |
| `90d6a2ad...tmp` | SHA-512 (SHA-256 already computed) | Same | Forensic copy |
| `aplysiopurpurin` value | SHA-256 of raw value bytes | Offline hive export + `certutil` | From `NTUSER.DAT` extraction |

---

## 3. Notes

- All 9 zero-byte `gfw-install-*.exe` files have a SHA-256 of `E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855` (the well-known hash of an empty file). This is trivially verifiable and not listed above.
- SHA-512 hashes for the two PNG `.tmp` files were **not computed** in Phase 3. They must be computed in Phase 5 from the forensic copies.
- The SHA-256 of `gfw-install-EDB9fH4s.exe` is the **highest-priority hash** to compute, as it enables immediate threat-intel lookups (VirusTotal, Microsoft Defender, etc.).
