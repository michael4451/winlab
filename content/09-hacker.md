@ The hacker mindset | Think like an attacker so you can defend, investigate and harden.
# hak-rules | Rules, ethics and your own lab | 6
"Hacker" first meant someone who understands a system deeply enough to make it do unexpected things. The skill is the same for attackers and defenders. The difference is **permission**.

**The rule:** only touch systems you own or have written permission to test. Curiosity is not a legal defence, and laws such as the US CFAA and the UK Computer Misuse Act cover access alone, even without damage.

**Build a lab** on a PC you own:
1. Turn on Hyper-V, or install VirtualBox.
2. Create a Windows 11 VM. Microsoft offers a free Enterprise evaluation.
3. Put it on an **internal or private** virtual switch, away from your home network.
4. Take a **snapshot** before each experiment.

**Legal places to practise:** Hack The Box, TryHackMe, OverTheWire, PicoCTF, and Microsoft Learn for the defensive side.

**A common language:** MITRE ATT&CK catalogues real techniques with IDs, for example T1053.005 for scheduled tasks. Defenders use it to ask "would we see this?"

| Phase | Attacker asks | Defender watches |
|---|---|---|
| Initial access | Who will click? | Mail, downloads, exposed ports |
| Execution | What can run? | Process creation |
| Persistence | How do I survive a reboot? | Run keys, tasks, services |
| Privilege escalation | What runs as SYSTEM badly? | Weak permissions |
| Lateral movement | What else can I reach? | Logons between PCs |
| Impact | Steal or encrypt? | Mass file changes |

? What separates penetration testing from a crime?
- The tools used
+ Written authorisation
- Whether damage was done
= Unauthorised access alone is an offence in most countries.
# hak-enum | Know the machine: enumeration | 8
The first thing a tester or an investigator does on a machine is look around. Run these on your own PC and be able to explain every line.

```ps
whoami /all
systeminfo
Get-LocalGroupMember Administrators
```
```ps
Get-NetTCPConnection -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
```
```ps
Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 1
```
```ps
Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location
```

Ask of each result: **Is it needed? Who can change it? What would I do with it if I were hostile?**

Save a **baseline** while the PC is healthy. Later, compare. New things stand out at once:

```ps
Get-Process | Select-Object ProcessName -Unique | Export-Csv ~\baseline.csv
$now = Get-Process | Select-Object ProcessName -Unique
Compare-Object (Import-Csv ~\baseline.csv) $now -Property ProcessName
```

No output means nothing changed.

! enum-start | List the programs that start automatically, with their commands.
$ Get-CimInstance Win32_StartupCommand | Select-Object Name, Command
! enum-base | Save a baseline of service names and states to ~\svc-baseline.csv.
$ Get-Service | Select-Object Name, Status | Export-Csv ~\svc-baseline.csv
? What makes a baseline powerful?
- It speeds up the PC
+ You can see what changed instead of judging everything
- It blocks malware
= Comparing against a known good state turns thousands of facts into a few differences.
# hak-persist | Where things hide: persistence | 8
Malware must survive a reboot. The places it can do so are limited, so learn the list and you can check any PC.

| Place | How to look |
|---|---|
| Run and RunOnce keys | `Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Run` (and HKLM) |
| Startup folder | `Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup"` |
| Scheduled tasks | `Get-ScheduledTask` |
| Services | `Get-CimInstance Win32_Service` |
| New accounts | `Get-LocalUser` |
| WMI subscriptions | Autoruns, WMI tab |
| Browser extensions | The browser's own list |

```ps
Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Run
Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run
```

**Signs of trouble**
- Runs from `C:\Users\Public`, `Temp` or `AppData`
- Names that imitate Windows, such as `svch0st.exe`
- PowerShell with `-WindowStyle Hidden` or `-EncodedCommand`
- No digital signature

```ps
Get-AuthenticodeSignature ~\Downloads\setup-tool.exe
```

On a real PC, use **Autoruns** from Sysinternals. It checks every location above and dozens more. Hide signed Microsoft entries and check what is left against VirusTotal.

! per-tasks | List every scheduled task with the command it runs.
$ Get-ScheduledTask | Format-List TaskName, Actions
! per-sig | Check the signature of C:\Windows\explorer.exe.
$ Get-AuthenticodeSignature C:\Windows\explorer.exe
? Which startup entry deserves a look first?
- OneDrive.exe in Program Files, signed
- SecurityHealthSystray.exe in System32
+ updater.exe in C:\Users\Public, unsigned
= Location, signature and name together tell the story.
# hak-logs | Reading the evidence: event logs | 9
Windows records a great deal. The skill is knowing the numbers.

| ID | Log | Meaning |
|---|---|---|
| 4624 / 4625 | Security | Sign-in succeeded / failed |
| 4672 | Security | Admin-level sign-in |
| 4688 | Security | Process created (auditing must be on) |
| 4698 | Security | Scheduled task created |
| 4720 / 4732 | Security | User created / added to a group |
| 1102 | Security | The log was cleared. Always investigate |
| 7045 | System | New service installed |
| 4104 | PowerShell | Script block text, decoded |
| 41 / 6008 | System | Unexpected shutdown |

**Logon types** in 4624: 2 keyboard, 3 network, 5 service, 7 unlock, 10 Remote Desktop.

```ps
Get-WinEvent -LogName System -MaxEvents 5
```
```admin
Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4625}
```

`-FilterHashtable` filters inside the log service, so it is far faster than piping to `Where-Object`. Add `StartTime=(Get-Date).AddHours(-24)` for the last day.

**Turn on better logging** on your real PC, in Group Policy or the registry: process creation with command line, PowerShell script block logging, and larger log sizes. For much richer detail, install **Sysmon** from Sysinternals.

! log-err | Show only Error events from the System log.
$ Get-WinEvent -FilterHashtable @{LogName='System'; Level=2}
! log-ok | As admin, find successful sign-ins (4624) in the Security log.
$! Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4624}
? 400 events with ID 4625 in ten minutes, then one 4624 from the same address. What happened?
- A user mistyped once
+ A password-guessing attack that probably succeeded
- A Windows update
= Many failures followed by a success is the classic pattern. Reset the account and investigate.
? What does event 1102 tell you?
- A backup finished
+ Someone cleared the Security log
- The disk is full
= Normal users have no reason to do that. Attackers do.
# hak-lol | Living off the land and script tricks | 8
Skilled attackers avoid bringing tools. They use programs already signed by Microsoft, because those look normal. These are called **LOLBins** and are catalogued at lolbas-project.github.io.

| Program | Real job | Suspicious when |
|---|---|---|
| `powershell.exe` | Administration | Hidden window, encoded command, started by Office |
| `certutil.exe` | Certificates | Downloading or decoding files |
| `mshta.exe` | Old HTML apps | Opening a web address |
| `rundll32.exe` | Runs DLL functions | DLL in Temp or no arguments |
| `regsvr32.exe` | Registers DLLs | Loading a remote script |
| `schtasks.exe`, `wmic.exe` (gone from newer builds) | Administration | Started by a document |

You cannot block them all, so judge **parent, command line and destination**.

**Encoding is not encryption.** `-EncodedCommand` is plain Base64 of UTF-16 text. Anyone can reverse it:

```ps
$b64 = 'RwBlAHQALQBEAGEAdABlAA=='
[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($b64))
```

> Always decode, never run. Decoding only turns text into other text, so it is safe.

**ClickFix**, a very common trick today, shows a fake CAPTCHA that tells you to press `Win+R`, then paste and press Enter. You run the attacker's PowerShell yourself. No genuine website ever asks for that.

! lol-dec | Decode this Base64 (UTF-16) text: aABpAA==
$ [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('aABpAA=='))
! lol-hash | Get the SHA256 hash of ~\Downloads\setup-tool.exe, as you would to look it up online.
$ Get-FileHash ~\Downloads\setup-tool.exe
? A web page says "press Win+R, paste, press Enter to prove you are human". What is it?
- A new CAPTCHA standard
+ An attack that makes you run a command
- A browser update
= Close the page. If you did paste it, disconnect and investigate.
# hak-priv | Privilege escalation: finding weak spots | 8
Escalation means going from normal user to SYSTEM. It nearly always relies on a **misconfiguration** or a **missing patch**. Audit your own machine for these:

| Weakness | Check | Fix |
|---|---|---|
| Missing updates | `Get-HotFix` | Update |
| Writable service program | `icacls` on the service's folder | Correct the permissions |
| Unquoted service path | `C:\Program Files\My App\svc.exe` without quotes may run `C:\Program.exe` | Add quotes |
| Writable folder in PATH | `$env:Path -split ';'` then `icacls` | Remove it |
| Passwords in files | `Select-String` for `password` | Use a vault |
| Vulnerable drivers | Core isolation → driver blocklist | Turn it on |

Search for unquoted paths with spaces:

```ps
Get-CimInstance Win32_Service | Where-Object { $_.PathName -notlike '"*' -and $_.PathName -match '^[^"]* [^"]*\.exe' } | Select-Object Name, PathName
```

No output is a good result.

**UAC is not a security boundary** by Microsoft's own definition. Bypasses exist. A separate standard account for daily use is a real boundary.

! priv-path | Print each folder in PATH on its own line.
$ $env:Path -split ';'
! priv-svc | List services that run as LocalSystem, with their program paths.
$ Get-CimInstance Win32_Service | Where-Object StartName -eq 'LocalSystem' | Select-Object Name, PathName
? Why is C:\Program Files\My App\svc.exe dangerous as an unquoted service path?
- Spaces slow down loading
+ Windows may try C:\Program.exe first
- It cannot start
= If an attacker can write that file, it runs with the service's rights.
# hak-harden | Harden a Windows 11 PC | 7
The checklist, in order of value for effort:

1. **Update** Windows, browser and apps (`winget upgrade --all`).
2. **Standard account** for daily use.
3. **Passkeys or an authenticator app** on your important accounts, plus a password manager.
4. **BitLocker on**, recovery key stored elsewhere.
5. **Backups**, one of them offline. Test a restore.
6. **Defender:** Tamper Protection, PUA protection, controlled folder access.
7. **Core isolation → Memory integrity** on.
8. **Remove what you do not use:** SMBv1, Remote Registry, inbound RDP.
9. **Firewall on** for all profiles.
10. **Logging on**, so you can investigate later.

Check several at once:

```admin
Get-NetFirewallProfile | Select-Object Name, Enabled
Get-Service RemoteRegistry | Select-Object Name, Status, StartType
Get-WindowsOptionalFeature -Online -FeatureName SMB1Protocol
```

For a professional standard, compare your PC with the **Microsoft Security Baselines** or the **CIS Benchmarks**.

> Hardening is a trade. Every restriction costs convenience, so decide what you protect and from whom. That is called a *threat model*.

! hard-smb | As admin, make sure SMB1Protocol is disabled.
$! Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol
? Which single step best limits the damage of malware you run by mistake?
- A second antivirus
+ Using a standard account
- Hiding your Wi-Fi name
= Without admin rights, malware cannot easily disable protection or reach other users.
