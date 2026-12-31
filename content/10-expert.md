@ Troubleshooting like an expert | A method, the deep tools, and a project to finish on.
# exp-method | A method that always works | 6
Amateurs try random fixes. Experts reduce the possibilities.

1. **Define it.** What exactly happens, since when, how often, for whom?
2. **What changed?** Updates, drivers, new apps, settings. This solves half of all cases.
3. **Reproduce it.** A problem you can trigger is nearly solved.
4. **Split it in half.** Another user account? Safe Mode? Another network? Each test removes half the causes.
5. **Read the evidence.** Event logs, Reliability Monitor, error codes.
6. **Change one thing**, then test.
7. **Write down** what fixed it.

**Reliability Monitor** is the best tool nobody uses: `perfmon /rel`. It shows crashes, installs and updates on one timeline.

**Decode error codes.** `0x80070005` is access denied: the last four digits, 0005, are the plain Windows error. Try `net helpmsg 5` on a real PC. `0x800700xx` codes all work this way.

**Clean boot** (`msconfig` → hide Microsoft services → disable the rest) tells you whether other software is to blame.

? A PC began crashing on Tuesday. What is your first question?
- How old is it?
+ What changed around Tuesday?
- Which antivirus does it use?
= Most new faults follow a change. Reliability Monitor and update history answer this in a minute.
# exp-repair | Repair Windows | 7
Go down this ladder and stop when it is fixed.

| Step | Command or place |
|---|---|
| 1. Restart | Not *shut down*. See Fast Startup |
| 2. Repair the component store | `DISM /Online /Cleanup-Image /RestoreHealth` |
| 3. Repair system files | `sfc /scannow` |
| 4. Check the disk | `chkdsk C: /scan` |
| 5. Undo | Uninstall the update, roll back the driver, System Restore |
| 6. Repair install | Settings → System → Recovery → Fix problems using Windows Update |
| 7. Reset this PC | Keeps files if you choose so |

**Why DISM before SFC?** SFC repairs files using copies in the component store, `C:\Windows\WinSxS`. If the store is damaged, SFC has nothing good to copy from.

```ps
sudo DISM /Online /Cleanup-Image /RestoreHealth
sudo sfc /scannow
```

**Windows will not start?** Interrupt boot three times or hold Shift while choosing Restart. You land in the **Recovery Environment** with Startup Repair, Safe Mode, System Restore and Command Prompt. Have your BitLocker recovery key ready.

! rep-sfc | As admin, check the integrity of system files.
$ sudo sfc /scannow
? SFC finds corrupt files but cannot fix them. What next?
- Reinstall Windows
+ Run DISM RestoreHealth, then SFC again
- Delete WinSxS
= DISM repairs the source that SFC copies from. Never delete WinSxS by hand.
# exp-crash | Blue screens and crash dumps | 6
A stop code is information. Write it down.

| Stop code | Usual suspect |
|---|---|
| `DRIVER_IRQL_NOT_LESS_OR_EQUAL` | A driver, often network or graphics |
| `PAGE_FAULT_IN_NONPAGED_AREA` | Driver or bad RAM |
| `CRITICAL_PROCESS_DIED` | System file corruption or a disk fault |
| `WHEA_UNCORRECTABLE_ERROR` | Hardware: heat, voltage, CPU |
| `INACCESSIBLE_BOOT_DEVICE` | Storage driver or BIOS mode changed |

Find past crashes:

```ps
Get-WinEvent -FilterHashtable @{LogName='System'; Id=41,1001}
Get-ChildItem C:\Windows\Minidump
```

**Read the dump** on a real PC with WinDbg, free in the Microsoft Store. Open the `.dmp` file and type `!analyze -v`. Look for `MODULE_NAME`. That is the prime suspect.

**Test the hardware:** `mdsched` for memory, `Get-PhysicalDisk` for disk health, and check temperatures under load.

One crash is a curiosity. The same stop code three times is a pattern.

! bsod-find | Find the bug check event (ID 1001) in the System log.
$ Get-WinEvent -FilterHashtable @{LogName='System'; Id=1001} | Format-List
? In WinDbg, what does !analyze -v give you first?
- A fixed driver
+ The likely faulty module and the reason
- A list of installed apps
= It names the module on the stack at the time of the crash. Treat it as a lead, not proof.
# exp-perf | Performance and Sysinternals | 8
A slow PC is always short of one of four things: **CPU, memory, disk or network**. Find which one first.

| Symptom | Look at |
|---|---|
| CPU at 100% | Task Manager → Details, sort by CPU |
| Constant disk activity | Resource Monitor → Disk |
| High memory and disk together | Not enough RAM, so it is paging |
| Slow only at sign-in | Task Manager → Startup apps |
| "System interrupts" high | A driver or hardware |

**Sysinternals** are free Microsoft tools written by kernel experts. Learn these four:

| Tool | Answers |
|---|---|
| **Process Explorer** | What is this process, who started it, what has this file open? |
| **Process Monitor** | Every file, registry and process action, live. Ends most "why does it fail?" mysteries |
| **Autoruns** | What starts automatically? |
| **TCPView** | Who is talking to whom? |

```ps
winget search sysinternals
```

**The Process Monitor recipe:** filter to your process, reproduce the fault, look for `ACCESS DENIED` or `NAME NOT FOUND` just before it failed. You have your cause.

! perf-top | List the 5 processes using the most memory, showing name and WS.
$ Get-Process | Sort-Object WS -Descending | Select-Object Name, WS -First 5
? An app fails silently, with no error. Which tool most likely shows why?
- Task Manager
+ Process Monitor
- Disk Cleanup
= It records the file or registry access that failed right before the app gave up.
? RAM is full and the disk is busy all the time. What is happening?
+ Windows is paging memory to disk
- The disk is being defragmented
- A virus scan always does this
= Close programs or add RAM. A faster disk only hides the problem.
# exp-project | Final project: a health report | 10
Put it all together: a script that inspects a PC and returns one object. Read it, run it, then improve it.

```ps
function Get-HealthReport {
    param([int]$MinFreeGB = 50)
    $os    = Get-CimInstance Win32_OperatingSystem
    $disk  = Get-CimInstance Win32_LogicalDisk
    $freeGB = [math]::Round($disk.FreeSpace / 1GB, 1)
    $fwOff = Get-NetFirewallProfile | Where-Object Enabled -eq $false
    $errors = Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2} -ErrorAction SilentlyContinue

    [pscustomobject]@{
        Computer     = $env:COMPUTERNAME
        Build        = $os.BuildNumber
        UptimeDays   = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalDays, 1)
        FreeGB       = $freeGB
        DiskOK       = $freeGB -ge $MinFreeGB
        FirewallOK   = -not $fwOff
        DefenderOK   = (Get-MpComputerStatus).RealTimeProtectionEnabled
        SystemErrors = @($errors).Count
        Admins       = (Get-LocalGroupMember Administrators).Name -join ', '
    }
}
Get-HealthReport
```

**Make it yours on a real PC**
- Add pending updates from `winget upgrade`, and battery health from `powercfg /batteryreport`.
- Save it daily with `Export-Csv -Append` and a scheduled task.
- Add `-ComputerName` and collect from several PCs.
- Put it in a Git repository.

**Where to go next**
- Books: *Windows Internals* by Russinovich, Ionescu and others, and *Learn PowerShell in a Month of Lunches*.
- Certifications: Microsoft MD-102 for desktops, SC-200 for security operations.
- Practice: solve every mission here without hints, then do the same in a VM.

! proj-report | Save a health report of your own to ~\report.json: an object with at least Computer and FreeGB, converted to JSON.
$ $free = [math]::Round((Get-CimInstance Win32_LogicalDisk).FreeSpace / 1GB, 1)
$ [pscustomobject]@{ Computer = $env:COMPUTERNAME; FreeGB = $free } | ConvertTo-Json | Set-Content ~\report.json
? Why should Get-HealthReport return an object and not formatted text?
+ So it can be exported, compared and collected from many PCs
- Objects use less memory
- Text is not allowed in functions
= That is the pipeline idea from module 3, and the habit that separates tools from throwaway scripts.
