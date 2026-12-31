@ How Windows works inside | The theory that lets you reason about problems nobody has written a guide for.
# int-modes | Kernel mode and user mode | 8
The processor runs code at two privilege levels that Windows uses:

- **User mode (ring 3):** your apps. Each has its own private memory. If one crashes, only it dies.
- **Kernel mode (ring 0):** the kernel and drivers. They share one memory space with full access to hardware. If one crashes, Windows stops with a **bug check**, known as the blue screen (black in newer versions).

An app cannot touch hardware directly. It asks:

```text
your app  →  kernel32.dll / user32.dll   (documented Windows API)
          →  ntdll.dll                   (thin system-call layer)
══════════ syscall: switch to kernel mode ══════════
          →  ntoskrnl.exe                (kernel and executive)
          →  drivers  →  hardware
```

**Why it matters in practice**
- Blue screens are nearly always drivers or hardware, because normal apps cannot cause them.
- Security products watch calls near `ntdll.dll`, and some malware tries to avoid that layer.
- Anti-cheat and antivirus software uses drivers to see everything. A bad driver there can take down millions of PCs, as a faulty CrowdStrike update did in July 2024.

**One level deeper:** on modern PCs, *virtualization-based security* puts secrets in a small separate environment that even the kernel cannot read.

? An ordinary app divides by zero and crashes. What happens to Windows?
+ Nothing, only the app ends
- Blue screen
- All apps restart
= User-mode processes are isolated. Only a fault in kernel mode stops the whole system.
? Which file is the last user-mode stop before the kernel?
- user32.dll
+ ntdll.dll
- explorer.exe
= ntdll.dll contains the small stubs that perform the system call.
# int-procs | Processes, threads, handles | 8
A **process** is a container: private memory, a security token, and open handles. It does not run. **Threads** run. Every process has at least one, and the scheduler gives threads short turns on CPU cores by priority.

A **handle** is a process's numbered ticket to a kernel object such as a file, registry key or another process. "File is in use" means some process holds a handle to it.

```ps
Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name
```

**Know the normal family tree.** Investigators spot malware by noticing what does not fit.

| Process | Parent | Normal facts |
|---|---|---|
| `System` | none | Always PID 4 |
| `smss.exe` | System | Starts sessions |
| `wininit.exe` | (smss, exited) | One, in session 0 |
| `services.exe` | wininit | One. Starts services |
| `lsass.exe` | wininit | One. Holds sign-in secrets |
| `svchost.exe` | services | Many. Always from System32 with `-k` |
| `explorer.exe` | (userinit, exited) | Your desktop. Parent of apps you click |

So `svchost.exe` running from a Downloads folder, or `lsass.exe` twice, is a red flag. So is Word starting PowerShell.

! proc-parent | Show the parent process ID of lsass.exe using Win32_Process.
$ Get-CimInstance Win32_Process -Filter "Name = 'lsass.exe'" | Select-Object Name, ParentProcessId
? What does the scheduler give CPU time to?
- Processes
+ Threads
- Handles
= A process is only the container. Its threads execute code.
? Which is suspicious?
- Fifteen svchost.exe processes
- System with PID 4
+ svchost.exe started by explorer.exe
= Genuine svchost.exe is started by services.exe and runs from System32.
# int-memory | Memory: why "free" RAM is wasted RAM | 7
Every process sees its own **virtual address space**. The CPU and the memory manager translate each 4 KB **page** to physical RAM, or to the page file on disk.

| Term | Meaning |
|---|---|
| Working set | Physical RAM a process uses right now |
| Private bytes / commit | Memory it has been promised, wherever that sits |
| Page file | `C:\pagefile.sys`, overflow for RAM and crash dumps |
| Standby list | RAM caching recently used files, given up instantly |
| Hard page fault | Data had to come from disk. Many of these feel slow |

**Do not chase free memory.** Windows fills spare RAM with cache because empty RAM does nothing. "RAM cleaner" apps throw the cache away and make things slower.

**Find a leak:** watch a process's commit size in Task Manager → Details over hours. If it climbs and never falls, it leaks.

```ps
Get-Process | Sort-Object WS -Descending | Select-Object Name, Id, @{n='MB'; e={[int]($_.WS / 1MB)}} -First 5
```

**Memory defences:** DEP stops data from being run as code. ASLR moves programs to random addresses. Together they make exploiting a bug much harder.

! mem-total | Add up the working set of all msedge processes.
$ Get-Process msedge | Measure-Object WS -Sum
? Task Manager shows 80% memory in use with few apps open, and the PC feels fast. What should you do?
- Run a RAM cleaner
- Delete the page file
+ Nothing
= Used memory is not a problem by itself. Worry about constant hard page faults or commit near its limit.
# int-boot | From power button to desktop | 7
```text
UEFI firmware      checks hardware, Secure Boot verifies the boot loader signature
Boot Manager       bootmgfw.efi reads the boot configuration (BCD)
Windows loader     winload.efi loads the kernel, registry SYSTEM hive, boot drivers
Kernel             ntoskrnl.exe starts memory, processes, drivers
smss.exe           first user-mode process, creates sessions
wininit.exe        session 0: services.exe, lsass.exe
winlogon.exe       your session: sign-in screen
userinit.exe       runs sign-in scripts, starts explorer.exe, then exits
explorer.exe       desktop; Run keys and Startup folder launch
```

**Use it to diagnose.** Where it stops tells you what failed. No logo: firmware or boot loader. Spinning dots, then a crash: a driver. A slow desktop after sign-in: startup apps.

**Fast Startup** saves the kernel to disk at shutdown and reloads it. So *Restart* is a truer fresh start than *Shut down*. This surprises even experienced people.

```ps
Get-CimInstance Win32_OperatingSystem | Select-Object LastBootUpTime
```

**Secure Boot** refuses unsigned boot loaders, and **Measured Boot** records each step in the TPM chip. BitLocker releases the disk key only if those measurements look right. That is why a firmware change can trigger the recovery-key screen.

! boot-time | Find when the lab PC last started.
$ Get-CimInstance Win32_OperatingSystem | Select-Object LastBootUpTime
? A driver acts up. Why pick Restart over Shut down?
+ With Fast Startup, shutting down keeps the old kernel state
- Shut down deletes drivers
- They are identical
= Restart always loads the kernel and drivers from scratch.
? A BitLocker recovery prompt appears after a BIOS update. Why?
- The disk is failing
+ The TPM measurements changed
- Malware encrypted the drive
= The TPM only releases the key if the boot chain matches what it recorded.
# int-registry | The registry | 8
The registry is Windows' settings database: a tree of **keys** (folders) holding **values** (name, type, data). PowerShell treats it as a drive.

| Hive | Holds |
|---|---|
| `HKLM` | Settings for the machine. Needs admin to change |
| `HKCU` | Your own settings. Really `HKEY_USERS\<your SID>` |
| `HKCR` | File associations, a merged view of both |

```ps
Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion
```
```ps
Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced
```

The value `HideFileExt` set to 1 hides extensions. Changing it is the same as clicking the setting:

```ps
Set-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced HideFileExt 0
```

| Common type | Contains |
|---|---|
| `REG_SZ` | Text |
| `REG_DWORD` | 32-bit number, often 0 or 1 for off and on |
| `REG_EXPAND_SZ` | Text with variables such as `%SystemRoot%` |
| `REG_MULTI_SZ` | List of texts |

> Before editing on a real PC, export the key: `reg export HKCU\Software\Thing backup.reg`. There is no undo. Skip "registry cleaners", which risk damage for no gain.

! reg-ver | Read DisplayVersion from HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion.
$ Get-ItemPropertyValue 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' DisplayVersion
! reg-new | Create the key HKCU:\Software\Demo with a value Level set to 1.
$ New-Item HKCU:\Software\Demo
$ Set-ItemProperty HKCU:\Software\Demo Level 1
? Why can you edit HKCU but not HKLM without elevation?
- HKLM is read-only for everyone
+ HKLM affects every user on the machine
- HKCU is not real
= Machine-wide changes need administrator rights. Your own settings do not.
# int-ntfs | NTFS: more than files and folders | 8
NTFS keeps a database called the **Master File Table**. Every file is a record with attributes: name, times, permissions and data. Very small files live entirely inside their record.

**Journaling.** Metadata changes are logged first, so a power cut does not corrupt the file system structure.

**Links.** A *hard link* is a second name for the same file. A *symbolic link* points to a path. A *junction* does so for folders.

**Alternate data streams.** A file can hold extra named streams that Explorer never shows. Windows uses one called `Zone.Identifier` to mark downloads:

```ps
Get-Item ~\Downloads\setup-tool.exe -Stream *
```
```ps
Get-Content ~\Downloads\setup-tool.exe -Stream Zone.Identifier
```

`ZoneId=3` means "from the internet". This **Mark of the Web** triggers SmartScreen and Office Protected View. Attackers want it gone, and hide data in other streams, so knowing how to look is a real skill.

**Shadow copies** are read-only snapshots that power System Restore and backups of open files. Ransomware usually deletes them first.

**Dev Drive** uses a different file system, ReFS, tuned for developer workloads.

! ads-write | Write a hidden stream named note on C:\Lab\servers.txt, then read it back.
$ Set-Content C:\Lab\servers.txt -Stream note -Value 'hidden text'
$ Get-Content C:\Lab\servers.txt -Stream note
? What does the Zone.Identifier stream record?
- The file's time zone
+ That the file came from another zone, such as the internet
- The encryption key
= It is the Mark of the Web, used by SmartScreen, Office and RemoteSigned.
? What does journaling protect after a power cut?
+ The file system structure
- Unsaved Word documents
- Deleted files
= It keeps the metadata consistent. It does not recover data you had not saved.
