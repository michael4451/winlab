@ Terminal and first commands | Navigate, read and change files without a mouse.
# term-what | Terminal, console, shell: who does what | 6
Three words that people mix up:

- **Terminal** is the window. Windows Terminal draws text, tabs and colours.
- **Shell** is the program inside it that understands your commands: PowerShell, Command Prompt, or Bash through WSL.
- **Console host** (`conhost.exe`) is the older plumbing that connects the two.

**Three shells you will meet**

| Shell | Program | Use it for |
|---|---|---|
| Command Prompt | `cmd.exe` | Old batch files, recovery environment |
| Windows PowerShell 5.1 | `powershell.exe` | Built in to every Windows PC, no longer gains features |
| PowerShell 7 | `pwsh.exe` | Modern, cross-platform. Install it: `winget install Microsoft.PowerShell` |

The panel beside this lesson is a **simulated Windows 11 PC** running a PowerShell 7 style shell. Files, services, users and logs are pretend, so you cannot break anything. Tap **Reset PC** to start over.

**Windows Terminal keys:** `Ctrl+Shift+T` new tab, `Alt+Shift+D` split pane, `Ctrl+Shift+P` command palette, `Ctrl+C` cancels a running command.

```ps
$PSVersionTable
```

! term-ver | Show which PowerShell version is running.
$ $PSVersionTable
? You open Windows Terminal and type a command. Which part interprets it?
- The terminal
+ The shell
- The kernel
= The terminal only displays text. The shell parses and runs your command.
? Which PowerShell is preinstalled on every Windows 11 PC?
+ Windows PowerShell 5.1
- PowerShell 7
- Neither
= PowerShell 7 is a separate install and runs side by side with 5.1.
# term-verbs | Verb-Noun and how to find any command | 7
Every PowerShell command, called a **cmdlet**, is named Verb-Noun: `Get-Process`, `Stop-Service`, `New-Item`. Learn the verbs and you can guess commands you have never seen.

| Verb | Meaning | Risk |
|---|---|---|
| `Get` | Read | Safe |
| `Set` | Change | Careful |
| `New` / `Remove` | Create / delete | Careful |
| `Start` / `Stop` / `Restart` | Control something running | Careful |
| `Test` | Yes-or-no question | Safe |

**The three discovery commands.** With these you never need to memorise anything:

```ps
Get-Command *network*
```
```ps
Get-Help Get-Service -Examples
```
```ps
Get-Process | Get-Member
```

`Get-Command` finds commands, `Get-Help` explains them, `Get-Member` shows what their output contains.

**Tab completes** command names, parameters and paths. Type `Get-Se` and press Tab. **↑** brings back earlier commands. On a real PC, `Ctrl+R` searches your history.

! term-find | Find every command whose noun is Service.
$ Get-Command -Noun Service
! term-help | Read the examples for Get-ChildItem.
$ Get-Help Get-ChildItem -Examples
? You want a command that turns something off, but do not know its name. Where do you start?
+ Get-Command -Verb Disable
- Search the registry
- Get-Process
= Disable is an approved verb, so every command that disables something is listed.
? Which command tells you what properties an object has?
- Get-Help
+ Get-Member
- Get-Command
= Pipe anything to Get-Member to see its properties and methods.
# term-nav | Moving around | 6
```ps
Get-Location
Set-Location C:\Lab
Get-ChildItem
```

| Symbol | Means |
|---|---|
| `.` | This folder |
| `..` | The parent folder |
| `~` | Your home folder |
| `\` | Root of the current drive |

An **absolute** path starts at the drive: `C:\Lab\logs`. A **relative** path starts where you are: `.\logs`.

Quote paths that contain spaces: `cd 'C:\Program Files'`.

**Aliases** are short names. `cd`, `ls`, `dir`, `cat` and `pwd` all point to cmdlets. Use them when typing and full names in scripts, so that others can read them.

```ps
Get-Alias ls, cd, cat
```

`Get-ChildItem` has three switches you will use daily: `-Recurse` goes into subfolders, `-Filter *.log` matches names, and `-File` or `-Directory` limits the type.

! nav-logs | Go to the folder C:\Lab\logs.
$ Set-Location C:\Lab\logs
! nav-recurse | From anywhere, list every .ps1 file inside your Documents folder and its subfolders.
$ Get-ChildItem ~\Documents -Recurse -Filter *.ps1
? You are in C:\Lab\logs. What does cd ..\.. do?
- Goes to C:\Lab
+ Goes to C:\
- Gives an error
= Each .. climbs one level: logs to Lab, then Lab to C:\.
# term-files | Create, copy, move, delete | 7
```ps
Set-Location ~
New-Item practice -ItemType Directory
Set-Content practice\todo.txt 'learn PowerShell'
Add-Content practice\todo.txt 'learn Windows internals'
Copy-Item practice\todo.txt practice\backup.txt
Rename-Item practice\backup.txt old.txt
Get-ChildItem practice
```

`Set-Content` **replaces** a file. `Add-Content` **appends** to it. The operators `>` and `>>` do the same with any command's output.

> `Remove-Item` does not use the Recycle Bin. Add `-WhatIf` first and PowerShell tells you what it would do without doing it. This habit will save you one day.

```ps
Remove-Item ~\practice -Recurse -WhatIf
```

**Wildcards:** `*` matches anything and `?` matches one character. `*.txt` is every text file, `IMG_00?.jpg` is IMG_001 to IMG_009.

! file-make | Create a folder named tools inside your home folder.
$ New-Item ~\tools -ItemType Directory
! file-write | Create ~\tools\readme.txt containing the text: my scripts
$ Set-Content ~\tools\readme.txt 'my scripts'
! file-copy | Copy C:\Lab\servers.txt into ~\tools.
$ Copy-Item C:\Lab\servers.txt ~\tools
! file-whatif | Preview deleting ~\tools and everything inside it, without deleting.
$ Remove-Item ~\tools -Recurse -WhatIf
? What is the difference between > and >>?
+ > overwrites the file and >> appends to it
- > appends and >> overwrites
- They are the same
= One arrow replaces everything in the file. Two arrows add to the end.
# term-read | Read and search text | 6
```ps
Get-Content C:\Lab\logs\app.log -Tail 5
```
```ps
Select-String -Path C:\Lab\logs\app.log -Pattern 'ERROR'
```

`Select-String` is the grep of PowerShell. The pattern is a **regular expression**:

| Pattern | Matches |
|---|---|
| `ERROR\|WARN` | Either word |
| `^2026` | Lines starting with 2026 |
| `\d+` | One or more digits |
| `10\.0\.0\.\d` | IP addresses 10.0.0.x (a plain `.` would match any character) |

On a real PC, `Get-Content app.log -Wait -Tail 20` follows a log live as it grows.

Each match is an object with `Line`, `LineNumber` and `Path`, so you can count and sort matches like anything else.

! read-tail | Show only the last 3 lines of C:\Lab\logs\app.log.
$ Get-Content C:\Lab\logs\app.log -Tail 3
! read-refused | Find the lines in that log that mention a refused connection.
$ Select-String -Path C:\Lab\logs\app.log -Pattern 'refused'
? Why write 10\.0\.0\.5 and not 10.0.0.5 in a pattern?
- Backslashes are path separators
+ An unescaped dot matches any character
- PowerShell needs it for numbers
= In a regular expression, a dot is a wildcard for one character. \. means a real dot.
