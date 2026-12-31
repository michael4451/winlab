@ PowerShell scripting | From one-liners to tools you would trust on a real machine.
# scr-vars | Variables, types and strings | 7
```ps
$name = 'Windows'
$version = 11
"$name $version"
'$name $version'
```

**Double quotes** expand variables. **Single quotes** are literal. For a property or calculation inside a string, wrap it: `"Used: $($p.WS / 1MB) MB"`.

The escape character is the **backtick**, not the backslash, because Windows paths use backslashes. `` `n `` is a new line and `` `t `` is a tab.

PowerShell picks types for you, but you can insist:

```ps
[int]'42' + 8
[datetime]'2026-01-01'
(Get-Date).AddDays(30).DayOfWeek
```

> The left side decides. `'5' + 3` is the text `53`, while `5 + '3'` is the number `8`.

Useful string tools: `-replace`, `-split`, `-join`, `.ToUpper()`, `.Trim()`, and the format operator:

```ps
'{0:N2} GB free on {1}' -f 288.0456, 'C:'
```

! var-str | Store your name in a variable called $me, then print "Hello, <name>" using that variable.
$ $me = 'Sam'
$ "Hello, $me"
! var-split | Split the text 'web01,web02,db01' into separate items.
$ 'web01,web02,db01' -split ','
? What does '$HOME' in single quotes print?
- Your home folder
+ The text $HOME
- An error
= Single quotes never expand. Use double quotes for the folder path.
? What is '5' + 3 in PowerShell?
- 8
+ 53
- An error
= The left value is a string, so + joins text.
# scr-collections | Arrays and hashtables | 6
An **array** is an ordered list. A **hashtable** maps keys to values.

```ps
$servers = 'web01', 'web02', 'db01'
$servers[0]
$servers[-1]
$servers.Count
```
```ps
$ports = @{ http = 80; https = 443; ssh = 22 }
$ports['ssh']
$ports.rdp = 3389
$ports
```

`-1` is the last item. `1..10` builds a range.

A **custom object** is what a good script should output, because it flows into every other command:

```ps
[pscustomobject]@{ Server = 'web01'; Port = 443; Online = $true }
```

**Splatting** keeps long commands readable. Put the parameters in a hashtable and pass it with `@`:

```ps
$opts = @{ Path = 'C:\Lab'; Recurse = $true; Filter = '*.log' }
Get-ChildItem @opts
```

! col-arr | Create an array $nums with the numbers 1 to 10, then print the last one.
$ $nums = 1..10
$ $nums[-1]
! col-hash | Create a hashtable $ages with a key ana set to 30, then print the value for ana.
$ $ages = @{ ana = 30 }
$ $ages.ana
? What does $list[-1] return?
- An error
+ The last item
- The first item
= Negative indexes count from the end.
# scr-flow | Decisions and loops | 7
```ps
$free = 12
if ($free -lt 10) { 'Critical' }
elseif ($free -lt 20) { 'Warning' }
else { 'OK' }
```
```ps
foreach ($s in Get-Content C:\Lab\servers.txt) {
    "Checking $s"
}
```
```ps
$n = 3
while ($n -gt 0) { "T-minus $n"; $n-- }
'Liftoff'
```
```ps
switch ('stopped') {
    'running' { 'Nothing to do' }
    'stopped' { 'Start it' }
    default   { 'Unknown state' }
}
```

`foreach (...)` is a statement and holds the whole list in memory. `ForEach-Object` works in the pipeline, one object at a time.

**True and false:** `$null`, `0`, an empty string and an empty array count as false. Almost everything else is true. So `if (Get-Process notepad -ErrorAction SilentlyContinue)` reads naturally.

Tip: press **Shift+Enter** in the terminal here to add a line without running.

! flow-loop | Print the squares of 1 to 5 using a loop.
$ foreach ($i in 1..5) { $i * $i }
! flow-if | Use if to print "yes" when C:\Lab exists.
$ if (Test-Path C:\Lab) { 'yes' }
? Which of these counts as false?
+ An empty string
- The text 'false'
- The number -1
= Any non-empty string is true, even 'false'. Any number except 0 is true.
# scr-funcs | Functions and parameters | 8
```ps
function Get-FolderSize {
    param(
        [Parameter(Mandatory)] [string]$Path,
        [int]$Decimals = 1
    )
    $sum = (Get-ChildItem $Path -Recurse -File | Measure-Object Length -Sum).Sum
    [pscustomobject]@{
        Path = $Path
        MB   = [math]::Round($sum / 1MB, $Decimals)
    }
}
Get-FolderSize ~\Downloads
```

What makes this a good function:
- An **approved verb** and singular noun (`Get-Verb` lists them on a real PC).
- **Typed parameters** with defaults.
- It **returns an object**, not formatted text, so you can sort and export the result.

> Everything a function outputs is returned, not only what follows `return`. A stray line that prints something becomes part of the result. Use `Write-Host` or `Write-Verbose` for messages.

Variables made inside a function vanish when it ends. That is **scope**.

! fn-double | Write a function named Get-Double that returns its number times two, then call it with 21.
$ function Get-Double { param([int]$Number) $Number * 2 }
$ Get-Double 21
? What should a reusable function output?
- Text made with Format-Table
+ Objects
- Write-Host messages
= Objects can be filtered, sorted and exported by whoever calls your function.
# scr-errors | When things fail | 7
PowerShell has two kinds of error:

- **Non-terminating**: prints red text and carries on. Most cmdlet errors are this kind.
- **Terminating**: stops the script unless caught.

`try`/`catch` only catches terminating errors, so add `-ErrorAction Stop`:

```ps
try {
    Get-Content C:\nope.txt -ErrorAction Stop
}
catch {
    "Could not read it: $($_.Exception.Message)"
}
finally {
    'This always runs'
}
```

| Setting | Effect |
|---|---|
| `-ErrorAction Stop` | Make it catchable |
| `-ErrorAction SilentlyContinue` | Hide it (still recorded in `$Error`) |
| `$ErrorActionPreference = 'Stop'` | Stop on any error, for a whole script |
| `$LASTEXITCODE` | Result of the last .exe; 0 usually means success |

**Read the red text.** It names the command, the item and the reason. "Access is denied" means elevation or permissions. "Is not recognized" means a typo or a missing program.

! err-catch | Try to read C:\missing.txt and print "caught" when it fails.
$ try { Get-Content C:\missing.txt -ErrorAction Stop } catch { 'caught' }
? Your catch block never runs although red text appears. Why?
- catch is broken in PowerShell 7
+ The error was non-terminating
- You need admin rights
= Add -ErrorAction Stop to the cmdlet so the error becomes terminating.
# scr-files | Scripts, profiles and execution policy | 7
A script is a text file ending in `.ps1`. Run it with a path, even when it is in the current folder: `.\hello.ps1`. PowerShell refuses bare names so a planted `dir.ps1` cannot hijack your commands.

```ps
Get-ExecutionPolicy -List
```

| Policy | Allows |
|---|---|
| `Restricted` | No script files. The default on Windows PCs |
| `RemoteSigned` | Local scripts run. Downloaded ones must be signed |
| `AllSigned` | Only signed scripts |
| `Bypass` | Everything, no warnings |

Downloaded files carry a hidden tag called the **Mark of the Web**. RemoteSigned checks for it. After you have read a script and trust it, `Unblock-File` removes the tag.

> Execution policy is a seat belt, not a lock. It prevents accidents. Anyone who can run commands can bypass it, so never count it as a security boundary.

**Your profile** is a script that runs whenever PowerShell starts. Its path is in `$PROFILE`. Put your aliases and functions there.

! file-policy | Allow local scripts for your own account only.
$ Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
! file-run | Run the script ~\Documents\Projects\hello.ps1 and pass it a name.
$ ~\Documents\Projects\hello.ps1 -Name Sam
? Is execution policy a security boundary?
- Yes, it stops attackers
+ No, it only prevents accidental script runs
- Only on Pro editions
= Attackers simply start PowerShell with -ExecutionPolicy Bypass or paste the code.
