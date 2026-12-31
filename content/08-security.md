@ The security model | How Windows decides who may do what, and what guards the secrets.
# sec-tokens | SIDs, tokens and integrity | 8
When you sign in, Windows builds an **access token**: your SID, your groups' SIDs, your privileges and an integrity level. Every process you start gets a copy.

When a process opens a file, the kernel compares **token** with the file's **security descriptor**. That is the whole idea.

```ps
whoami /user
whoami /priv
```

**Integrity levels** add a second fence:

| Level | Who |
|---|---|
| System | Services and the OS |
| High | Elevated programs |
| Medium | Normal programs |
| Low / AppContainer | Browser tabs, Store apps |

A lower level cannot write to a higher one, even with the same user. So a hijacked browser tab cannot simply rewrite your documents.

**Privileges** are special powers. `SeDebugPrivilege` can open any ordinary process. `SeBackupPrivilege` can read any file. `SeImpersonatePrivilege` can act as another user. When auditing accounts, look for these first.

! tok-priv | Compare your privileges when elevated: run whoami /priv as admin.
$ sudo whoami /priv
? What does the kernel compare to decide on file access?
- Your password and the file's password
+ Your token and the file's security descriptor
- The file's size and your quota
= Your password is only used at sign-in. After that the token represents you.
# sec-acl | Permissions | 7
Each file has a list of rules called a **DACL**. Each entry says allow or deny, who, and what.

```ps
icacls C:\Windows
```
```ps
Get-Acl ~\Documents\notes.txt | Format-List
```

| icacls | Meaning |
|---|---|
| `F` `M` `RX` `R` `W` | Full, Modify, Read & execute, Read, Write |
| `(OI)(CI)` | Files and folders inside inherit it |
| `(I)` | This entry was inherited |

**Order of evaluation:** explicit deny, explicit allow, inherited deny, inherited allow. No matching entry means no access.

Files in `C:\Windows` belong to **TrustedInstaller**, not to administrators. That stops an elevated program from casually replacing system files.

> The mistake that creates most local vulnerabilities is a folder or program that runs as SYSTEM but is writable by ordinary users.

**Shares** have their own permissions as well. Over the network, the stricter of share and NTFS permissions applies.

! acl-owner | Find out who owns C:\Windows\explorer.exe.
$ Get-Acl C:\Windows\explorer.exe | Select-Object Owner
? A program in C:\Tools runs as SYSTEM, and all Users have Modify on the folder. What is the risk?
+ Any user can replace it and gain SYSTEM rights
- The program runs slower
- None, since users are not admins
= This is a classic privilege escalation flaw. Fix the folder permissions.
# sec-creds | Passwords, LSASS and Windows Hello | 8
| Store | Holds | Protected by |
|---|---|---|
| SAM (`System32\config\SAM`) | Local password hashes | Locked by the kernel, encrypted with the SYSTEM hive |
| LSASS memory | Secrets of signed-in users | LSA protection, Credential Guard |
| Credential Manager | Saved web and network logins | DPAPI, tied to your sign-in |
| TPM chip | Hello and BitLocker keys | Hardware |

**A hash can be as good as a password.** With the NTLM protocol, someone who steals a hash can sign in elsewhere without cracking it. This is called *pass the hash*. It is why reusing one local admin password on every PC is dangerous. Windows LAPS solves that with a random password per PC.

**Defences that matter**
- **LSA protection** runs LSASS as a protected process, so ordinary admin tools cannot read it.
- **Credential Guard** moves secrets out of the kernel's reach using virtualization.
- **Windows Hello** uses a key pair locked in the TPM. A PIN only works on that one device, which is why it is safer than a password.
- **Passkeys** apply the same idea to websites and cannot be phished.

```ps
Get-ItemPropertyValue HKLM:\SYSTEM\CurrentControlSet\Control\Lsa RunAsPPL
```

! cred-ppl | Check whether LSA protection (RunAsPPL) is on.
$ Get-ItemPropertyValue HKLM:\SYSTEM\CurrentControlSet\Control\Lsa RunAsPPL
? Why is a 6-digit Hello PIN safer than a long password?
- PINs are harder to guess
+ It works only on that device and the TPM limits guesses
- It is stored in the cloud
= A stolen PIN is useless without the physical PC.
? What does LAPS fix?
- Slow sign-ins
+ The same local admin password on every PC
- Forgotten PINs
= One stolen shared password or hash would otherwise open the whole network.
# sec-encrypt | BitLocker, TPM and Secure Boot | 6
Your sign-in password does not protect a stolen disk. Without encryption, someone can plug it into another PC and read everything. **BitLocker** fixes that. Home edition has a simpler version called Device encryption.

```admin
Get-BitLockerVolume
Confirm-SecureBootUEFI
Get-Tpm
```

The chain works together:
1. **Secure Boot** only starts signed boot loaders.
2. **Measured Boot** records each step in the **TPM**.
3. The TPM releases the BitLocker key only if the record matches.

> New Windows 11 installs with a Microsoft account often turn on encryption automatically. Find your recovery key **today** at account.microsoft.com/devices/recoverykey. Without it, a repair can cost you everything on the disk.

BitLocker protects a PC that is **off**. While it runs and is unlocked, data is readable. For high-risk travel, shut down instead of using sleep, and add a pre-boot PIN.

! enc-status | As admin, check whether drive C: is encrypted.
$! Get-BitLockerVolume
! enc-on | As admin, encrypt C: with a recovery password.
$! Enable-BitLocker C: -RecoveryPasswordProtector
? A thief takes your powered-off, unencrypted laptop. What does your Windows password protect?
- All your files
- Only Documents
+ Nothing on the disk
= The disk can be read from another system. Only encryption prevents that.
# sec-defender | Defender and the layers around it | 7
```ps
Get-MpComputerStatus
```

| Layer | Stops |
|---|---|
| **SmartScreen** | Unknown downloads and phishing pages |
| **Defender Antivirus** | Known malware and suspicious behaviour |
| **AMSI** | Scripts, scanned after they are decoded in memory |
| **Attack surface reduction** | Risky behaviour, such as Office starting programs |
| **Controlled folder access** | Unknown apps changing your documents |
| **App Control / AppLocker** | Anything not on an approved list |
| **Tamper Protection** | Attempts to switch Defender off |

**Exclusions are holes.** Attackers add their folder to the exclusion list. Review it:

```admin
Get-MpPreference | Select-Object ExclusionPath
```

Turn on protection against unwanted programs and run a scan:

```admin
Set-MpPreference -PUAProtection Enabled
Start-MpScan -ScanType QuickScan
```

Stubborn infection? Use **Microsoft Defender Offline scan**. It reboots and scans before Windows, and the malware, can start.

! def-status | Check whether real-time protection is on.
$ Get-MpComputerStatus | Select-Object RealTimeProtectionEnabled
! def-cfa | As admin, enable controlled folder access.
$! Set-MpPreference -EnableControlledFolderAccess Enabled
? Why does AMSI matter for PowerShell attacks?
- It blocks PowerShell
+ It scans the script after decoding, when hiding tricks are undone
- It encrypts scripts
= Encoding hides text on disk. By the time the engine runs it, AMSI sees the plain code.
