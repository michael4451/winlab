@ Administration | Run a Windows machine the way professionals do.
# adm-uac | Admin rights and elevation | 6
Even if your account is an administrator, Windows starts your programs **without** those rights. UAC gives you two tokens at sign-in: a filtered one for daily work and a full one used only when you approve a prompt.

```ps
whoami /groups
```

`Medium Mandatory Level` means not elevated. `High` means elevated.

**Get an elevated terminal**
- `Win+X` → Terminal (Admin)
- `Start-Process wt -Verb RunAs`
- `sudo <program>` on 24H2 and later, once switched on in Settings → System → Advanced (called *For developers* on older builds). It runs programs, as in `sudo sfc /scannow`, but not cmdlets. For those, use an elevated terminal

In this lab, tap **Admin** in the terminal bar.

> Elevate for one job, then close the window. Any script you paste into an elevated terminal owns the whole machine.

! uac-try | Elevate the lab terminal with the button, sudo or Start-Process, then check your groups while elevated.
$ sudo whoami /groups
? You are in the Administrators group, yet get "Access is denied". Why?
- Your account is broken
+ Your terminal is running with the filtered token
- Windows Home blocks admins
= Start the terminal elevated to use the full token.
# adm-services | Processes and services | 7
A **service** is a program Windows runs in the background, often before anyone signs in. The Service Control Manager (`services.exe`) starts them.

```ps
Get-Service | Where-Object Status -eq 'Running'
```

| Startup type | Meaning |
|---|---|
| Automatic | Starts at boot |
| Automatic (Delayed) | Starts shortly after boot |
| Manual | Starts when something needs it |
| Disabled | Cannot start |

`svchost.exe` is a shared host for services that live in DLL files. To see who is inside:

```ps
tasklist /svc
```

**Changing a service needs admin rights:**

```admin
Restart-Service Spooler
```

The best diagnostic question is what a service **runs** and **as whom**:

```ps
Get-CimInstance Win32_Service | Select-Object Name, StartName, PathName -First 5
```

`LocalSystem` has almost total power. `LocalService` and `NetworkService` have far less.

! svc-stop | As admin, stop the Windows Search service (WSearch).
$! Stop-Service WSearch
! svc-disable | As admin, set the Remote Registry service to Disabled and verify it.
$! Set-Service RemoteRegistry -StartupType Disabled
$ Get-Service RemoteRegistry | Select-Object Name, StartType
! svc-kill | End the notepad process.
$ Stop-Process -Name notepad
? Why are there so many svchost.exe processes?
- A virus copies itself
+ Each hosts one or more Windows services
- One per open app
= Splitting services into separate hosts improves stability and security.
# adm-users | Users and groups | 6
Every account has a **SID**, a unique ID like `S-1-5-21-…-1001`. Permissions store the SID, not the name. Rename the account and access stays. Delete it and recreate the same name, and access is gone.

```ps
Get-LocalUser
Get-LocalGroupMember Administrators
```

The built-in Administrator always ends in `-500`, and Guest in `-501`, even when renamed.

**Create a standard user** (admin):

```admin
New-LocalUser visitor -NoPassword -Description 'Temporary'
Add-LocalGroupMember Users visitor
```

On a real PC, prompt for a password so it never lands in your history: `New-LocalUser visitor -Password (Read-Host -AsSecureString)`.

**Least privilege** is the core rule: give each account only what it needs. Daily use of a standard account blocks many attacks outright.

! usr-admins | List who is in the Administrators group.
$ Get-LocalGroupMember Administrators
! usr-new | As admin, create a local account called helper without a password.
$! New-LocalUser helper -NoPassword
? You delete the account "sam" and create a new "sam". Can it open the old sam's private files?
- Yes, the name matches
+ No, the new account has a different SID
- Only on FAT32
= Permissions refer to SIDs. Names are only labels.
# adm-software | Software with winget | 5
`winget` installs, updates and removes software from the terminal.

```ps
winget search vscode
```
```ps
winget install Microsoft.VisualStudioCode
```
```ps
winget upgrade
```

| Command | Does |
|---|---|
| `winget upgrade --all` | Updates everything it can |
| `winget list` | Shows what is installed |
| `winget export -o apps.json` | Saves your list of apps |
| `winget import apps.json` | Reinstalls them on a new PC |

Use the exact ID, as in `--id Git.Git -e`, so a similar name cannot be installed by mistake. winget checks each installer's hash against its manifest.

Good first installs: `Microsoft.PowerShell`, `Microsoft.PowerToys`, `Microsoft.VisualStudioCode`, `Git.Git`, `7zip.7zip`, and the Sysinternals Suite.

! wg-install | Install PowerToys with winget.
$ winget install Microsoft.PowerToys
! wg-upgrade | Upgrade everything that has an update.
$ winget upgrade --all
? Why install by exact ID?
- It downloads faster
+ So a package with a similar name cannot be picked by mistake
- IDs skip the hash check
= Look-alike names are a real supply-chain trick.
# adm-tasks | Automate with Task Scheduler | 7
Task Scheduler runs programs at a time or on an event. A task has a **trigger** (when), an **action** (what) and a **principal** (as whom).

```ps
Get-ScheduledTask | Select-Object TaskPath, TaskName, State
```

Create one that runs a script each morning:

```ps
$action  = New-ScheduledTaskAction -Execute 'pwsh.exe' -Argument '-NoProfile -File C:\Lab\report.ps1'
$trigger = New-ScheduledTaskTrigger -Daily -At 9am
Register-ScheduledTask -TaskName 'Morning report' -Action $action -Trigger $trigger
```

Look inside any task to see what it really runs:

```ps
Get-ScheduledTask 'Morning report' | Select-Object -ExpandProperty Actions
```

Task Scheduler's **history** is off by default on many PCs. Turn it on when a task fails, and check *Last Run Result*: `0x0` is success.

> Malware loves scheduled tasks because they survive reboots and can run as SYSTEM. You will hunt for one later.

! task-new | Create a daily task called Cleanup that runs pwsh.exe.
$ $a = New-ScheduledTaskAction -Execute pwsh.exe
$ $t = New-ScheduledTaskTrigger -Daily -At 6pm
$ Register-ScheduledTask -TaskName Cleanup -Action $a -Trigger $t
? Which part of a task decides what rights it has?
- Trigger
- Action
+ Principal
= The principal is the account and run level.
# adm-wsl | WSL, Sandbox and Hyper-V | 5
Windows can run other systems safely inside itself.

| Feature | What you get | Edition |
|---|---|---|
| **WSL 2** | A real Linux kernel and shell beside Windows | All |
| **Windows Sandbox** | A throwaway clean Windows. Closes, forgets everything | Pro and up |
| **Hyper-V** | Full virtual machines with snapshots | Pro and up |

```ps
sudo wsl --install
```

After a reboot you have Ubuntu. Windows drives appear at `/mnt/c`, and Linux files at `\\wsl$`. Keep project files on the Linux side for speed.

**Sandbox is the right place for an unknown installer.** Turn it on:

```admin
Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM
```

A **virtual machine with a snapshot** is your future hacking lab: break it, roll back, repeat.

! wsl-features | As admin, list the optional Windows features.
$! Get-WindowsOptionalFeature -Online
? You must open a suspicious installer once. What is the best tool?
- Your admin account
+ Windows Sandbox
- Safe Mode
= The sandbox is isolated and destroyed on close. Some malware does detect sandboxes, so a clean result is not proof.
