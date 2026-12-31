@ Windows 11, fluently | Move around the system faster than most people who use it daily.
# win-map | The map: what Windows 11 is made of | 6
Windows is easier once you know the few places everything lives. Learn these and you can predict where a setting, a program or a problem is.

| Layer | What it is | Where you meet it |
|---|---|---|
| Shell | Desktop, taskbar, Start, File Explorer | `explorer.exe` |
| Settings | The modern control surface | `Win+I` |
| Control Panel and consoles | Older tools, still needed for depth | `control`, `services.msc`, `eventvwr` |
| Terminal | Text control of everything | `wt` |
| Services | Background programs with no window | `services.msc` |
| Kernel and drivers | Hardware, memory, security | You see its effects, not its face |

**Editions matter.** Home lacks Group Policy, Hyper-V, full BitLocker management, Windows Sandbox and incoming Remote Desktop. Pro has them. Enterprise and Education add managed-security features.

**Versions matter too.** Windows 11 gets one feature update a year, named by year and half: 24H2, 25H2. Quality updates arrive on the second Tuesday of each month, known as Patch Tuesday.

> Registry quirk: `ProductName` still says "Windows 10" on Windows 11. The build number is the truth. 22000 or higher means Windows 11.

```ps
Get-CimInstance Win32_OperatingSystem | Select-Object Caption, BuildNumber, OSArchitecture
```

! win-build | Find the build number of the lab PC using any command you like.
$ Get-ComputerInfo -Property OsBuildNumber
? A PC reports build 26200. What is it running?
- Windows 10
+ Windows 11
- Windows Server only
= Windows 11 starts at build 22000. Build 26200 is version 25H2.
? You need to host Remote Desktop sessions on your own PC. Which edition is the minimum?
- Home
+ Pro
- Any edition works
= Home can connect out to other PCs, but only Pro and higher accept incoming connections.
# win-keys | Keyboard shortcuts that matter | 5
Experts look fast because they rarely touch the mouse. Learn five of these a day.

| Keys | Does |
|---|---|
| `Win+X` | Power-user menu: Terminal (Admin), Device Manager, Disk Management |
| `Win+R` | Run box. Add `Ctrl+Shift+Enter` to run elevated |
| `Win+V` | Clipboard history |
| `Win+Shift+S` | Screenshot a region |
| `Win+Arrow`, `Win+Z` | Snap windows, choose a snap layout |
| `Win+Ctrl+D`, `Win+Ctrl+←/→` | New virtual desktop, switch desktops |
| `Ctrl+Shift+Esc` | Task Manager directly |
| `Win+E`, `Win+I`, `Win+L` | Explorer, Settings, lock |
| `Win+Pause` | System information |
| `Win+Ctrl+Shift+B` | Restart the graphics driver when the screen freezes |

`Ctrl+Alt+Del` is special. The kernel handles it, so no ordinary program can fake or block it. That is why it is called the *secure attention sequence*.

**Run-box commands worth memorising:** `winver`, `msinfo32`, `services.msc`, `devmgmt.msc`, `diskmgmt.msc`, `eventvwr`, `taskschd.msc`, `resmon`, `ncpa.cpl`, `appwiz.cpl`, `shell:startup`.

? Which shortcut opens a menu with Terminal (Admin)?
- Win+R
+ Win+X
- Win+A
= Win+X opens the power-user menu. Win+A opens quick settings.
? Your screen goes black but the PC still responds to sound keys. What do you try first?
- Hold the power button
+ Win+Ctrl+Shift+B
- Win+L
= That shortcut restarts the graphics driver without losing your open work.
# win-files | Where everything lives on disk | 7
A path reads left to right, from drive to file: `C:\Users\learner\Documents\notes.txt`.

| Path | Contents |
|---|---|
| `C:\Windows` | The operating system. Look, do not edit |
| `C:\Windows\System32` | 64-bit system programs (yes, despite the name) |
| `C:\Windows\SysWOW64` | 32-bit system programs on 64-bit Windows |
| `C:\Program Files` | 64-bit apps |
| `C:\Program Files (x86)` | 32-bit apps |
| `C:\ProgramData` | App data shared by all users (hidden) |
| `C:\Users\<you>` | Your profile: `~` in PowerShell |
| `~\AppData\Local` | Your per-machine app data and temp files (hidden) |
| `~\AppData\Roaming` | Your app settings that can follow you between PCs |

**File extensions decide what opens a file**, and Explorer hides them by default. Turn them on: Explorer → View → Show → File name extensions. Otherwise `invoice.pdf.exe` looks like `invoice.pdf`, which is one of the oldest tricks there is.

**Environment variables** hold paths that differ per PC. Write `$env:TEMP`, not a hard-coded path.

```ps
Get-ChildItem C:\
```
```ps
Get-ChildItem C:\ -Force
```
The second one shows hidden and system items: `pagefile.sys` is virtual memory on disk and `hiberfil.sys` holds RAM during hibernation.

! win-hidden | List the hidden items in your profile folder.
$ Get-ChildItem ~ -Hidden
! win-env | Print your temp folder path using an environment variable.
$ $env:TEMP
? On 64-bit Windows, where do 64-bit system files live?
+ System32
- SysWOW64
- System64
= The name System32 was kept so old programs did not break. SysWOW64 means "Windows 32-bit on Windows 64-bit".
? Why should file extensions be visible?
- It makes files open faster
+ So a file like report.pdf.exe cannot pose as a PDF
- Windows needs them for indexing
= With extensions hidden, only "report.pdf" would be shown.
# win-settings | Settings, updates and backup | 5
Every Settings page has an address you can launch: `ms-settings:windowsupdate`, `ms-settings:network`, `ms-settings:about`. These work in the Run box and in Terminal.

```ps
Start-Process ms-settings:windowsupdate
```

**A good first hour on a new PC**
1. Install all Windows updates, including optional driver updates you need.
2. Turn on file extensions and clipboard history.
3. Check encryption: Settings → Privacy & security → Device encryption (or BitLocker on Pro). Save the recovery key outside the PC.
4. Set up backup. Windows Backup and OneDrive cover files and settings. An external drive that you unplug covers ransomware.
5. Uninstall what you do not use, and check Startup apps in Task Manager.
6. Do daily work in a standard account and keep a separate administrator account.

> The 3-2-1 rule: 3 copies, on 2 kinds of storage, 1 of them away from the PC. A synced folder alone is not a backup, because deletions sync too.

```ps
Get-HotFix | Sort-Object InstalledOn -Descending
```

! win-hotfix | List installed updates.
$ Get-HotFix
? Why is OneDrive sync alone not a full backup?
- It is too slow
+ Deleted or encrypted files can sync the damage
- It only stores photos
= Version history helps, but an offline copy is what survives ransomware or an account problem.
