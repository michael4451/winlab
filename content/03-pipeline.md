@ Objects and the pipeline | The idea that makes PowerShell different from every older shell.
# pipe-objects | Text versus objects | 7
Older shells pass **text** between programs. To get the process ID you count columns and cut strings. PowerShell passes **objects**: structured things with named properties.

```ps
Get-Process notepad | Select-Object Name, Id, WS
```

What you see on screen is only a *view*. The real object has far more in it:

```ps
Get-Process notepad | Format-List *
```

The pipe `|` hands each object from the left command to the right one. A pipeline almost always follows the same shape:

**Get → filter → sort → pick → output**

```ps
Get-Process | Where-Object WS -gt 100MB | Sort-Object WS -Descending | Select-Object Name, Id -First 5
```

Read it aloud: get processes, keep those using over 100 MB, sort by memory from largest, show name and ID of the top five. PowerShell understands `KB`, `MB`, `GB` and `TB` as numbers.

To use one property of one object, use a dot:

```ps
(Get-Process notepad).Id
```

! pipe-first | Show the 3 processes with the highest CPU.
$ Get-Process | Sort-Object CPU -Descending | Select-Object -First 3
! pipe-dot | Print only the Status of the Spooler service.
$ (Get-Service Spooler).Status
? What travels through a PowerShell pipeline?
- Lines of text
+ Objects
- Files
= That is why you can sort by a property without cutting text into columns.
# pipe-filter | Filtering with Where-Object | 7
Two ways to write it. The short form handles one test:

```ps
Get-Service | Where-Object Status -eq 'Stopped'
```

The script-block form handles anything. `$_` means "the current object":

```ps
Get-Service | Where-Object { $_.Status -eq 'Stopped' -and $_.StartType -ne 'Disabled' }
```

| Operator | Meaning | Operator | Meaning |
|---|---|---|---|
| `-eq` `-ne` | equal, not equal | `-like` | wildcard match: `'Win*'` |
| `-gt` `-ge` | greater, or equal | `-match` | regular expression match |
| `-lt` `-le` | less, or equal | `-in` `-contains` | membership in a list |

Text comparisons ignore case. Add a `c` for case-sensitive: `-ceq`, `-clike`.

> `=` assigns and `>` writes a file. Using them for comparison is the classic beginner bug. `if ($x > 5)` quietly creates a file named 5.

**Filter left.** If a command can filter by itself, let it. `Get-ChildItem -Filter *.log` is much faster than getting everything and filtering afterwards.

! filt-run | List only the services that are running.
$ Get-Service | Where-Object Status -eq 'Running'
! filt-big | List files in Downloads larger than 50 MB.
$ Get-ChildItem ~\Downloads | Where-Object Length -gt 50MB
? What does $_ mean?
- The last error
+ The current object in the pipeline
- An empty variable
= Inside a script block it stands for whichever object is being processed. $PSItem is the same thing.
? Which is correct for "greater than 5"?
- $x > 5
+ $x -gt 5
- $x gt 5
= The > character redirects output to a file.
# pipe-shape | Group, measure, calculate | 7
```ps
Get-Service | Group-Object Status
```
```ps
Get-ChildItem ~\Pictures | Measure-Object Length -Sum -Average
```

**Calculated properties** create new columns. `n` is the name, `e` is the expression:

```ps
Get-ChildItem ~\Downloads | Select-Object Name, @{n='MB'; e={[math]::Round($_.Length / 1MB, 1)}} | Sort-Object MB -Descending
```

**ForEach-Object** runs code once per object:

```ps
1..5 | ForEach-Object { "Server number $_" }
```

Real data works the same way. CSV rows become objects, so this is a spreadsheet in one line:

```ps
Import-Csv ~\Documents\budget.csv | Group-Object Category | Select-Object Name, @{n='Total'; e={($_.Group | Measure-Object Amount -Sum).Sum}}
```

! shape-count | Count how many processes are running.
$ Get-Process | Measure-Object
! shape-size | Get the total size of all files in your Downloads folder.
$ Get-ChildItem ~\Downloads | Measure-Object Length -Sum
! shape-group | Group the running processes by name.
$ Get-Process | Group-Object ProcessName
? What does @{n='KB'; e={$_.Length/1KB}} do inside Select-Object?
+ Adds a new column calculated for each object
- Renames the file
- Filters files over 1 KB
= n (or Name) is the heading, e (or Expression) is code run for each object.
# pipe-output | Formatting and exporting | 6
**Format last.** `Format-Table` and `Format-List` turn objects into layout instructions for the screen. After them the data is gone, so never put them before `Sort-Object` or `Export-Csv`.

> A column ending in `…` was cut to fit the screen. Pipe to `Format-List` to see the full value.

| Goal | Use |
|---|---|
| Look at it | `Format-Table`, `Format-List` |
| Open in Excel | `Export-Csv file.csv` |
| Give to another program | `ConvertTo-Json` |
| Save what you see | `> file.txt` or `Out-File` |
| Search it interactively | `Out-GridView` (real PC) |
| Copy it | `\| clip` or `Set-Clipboard` (real PC) |

```ps
Get-Service | Select-Object Name, Status | Export-Csv ~\services.csv
Get-Content ~\services.csv -TotalCount 4
```
```ps
Get-Process notepad | Select-Object Name, Id | ConvertTo-Json
```

! out-csv | Export the name and ID of all processes to ~\procs.csv.
$ Get-Process | Select-Object Name, Id | Export-Csv ~\procs.csv
! out-json | Show the Spooler service's name and status as JSON.
$ Get-Service Spooler | Select-Object Name, Status | ConvertTo-Json
? Why does Get-Process | Format-Table Name | Export-Csv x.csv give a useless file?
- CSV cannot store names
+ Format-Table outputs layout objects, not processes
- Export-Csv needs admin rights
= Use Select-Object to choose columns when more commands follow. Format only at the very end.
