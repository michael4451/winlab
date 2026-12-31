// Missions: a broken or compromised PC and a list of objectives. No step-by-step help unless asked.
import { toStr } from './ps.js';
const seen = (c, re) => !c.errs && re.test(c.text);
const said = (c, re) => re.test(c.line) || re.test(c.text);
const X = 'C:\\Users\\Public\\Libraries\\svch0st.exe';
export const missions = [
  { id: 'disk', setup: 'disk', title: 'The vanishing disk space', level: 'Beginner', brief: 'A user says 20 GB disappeared from drive C: in one night. Find the file that ate it, and get the space back without deleting anything personal.',
    steps: [
      { t: 'Check how much space is free on C:.', sol: ['Get-Volume'], ok: c => c.ran.some(r => /Get-(Volume|PSDrive)|Get-CimInstance/.test(r)) && seen(c, /C/) },
      { t: 'Find the largest file in the user profile, including hidden folders.', sol: ['Get-ChildItem C:\\Users\\learner -Recurse -Force -File | Sort-Object Length -Descending | Select-Object Name, Length, Directory -First 5'], ok: c => seen(c, /render-cache/) },
      { t: 'Delete that one temp file.', sol: ['Remove-Item $env:TEMP\\render-cache.tmp'], ok: c => !c.w.find('~\\AppData\\Local\\Temp\\render-cache.tmp') && !!c.w.find('~\\Videos\\screen-recording.mp4') },
    ], debrief: 'Files in Temp can be deleted safely when no program uses them. Storage Sense does this on a schedule. On a real PC, WizTree or WinDirStat draws the same picture.' },
  { id: 'service', setup: 'service', title: 'Nobody can print', level: 'Beginner', brief: 'Printing stopped an hour ago for everyone who uses this PC. Find out why and get it working so that it survives a reboot.',
    steps: [
      { t: 'Check the state of the print service.', sol: ['Get-Service Spooler | Select-Object Name, Status, StartType'], ok: c => seen(c, /Spooler/i) },
      { t: 'Find the event that shows when its startup type changed (ID 7040).', sol: ["Get-WinEvent -FilterHashtable @{LogName='System'; Id=7040} | Format-List"], ok: c => c.ran.includes('Get-WinEvent') && seen(c, /7040|start type/) },
      { t: 'Set it to start automatically (admin).', sol: ['!Set-Service Spooler -StartupType Automatic'], ok: c => c.w.services.find(s => s.n === 'Spooler').start === 'Automatic' },
      { t: 'Start it.', sol: ['!Start-Service Spooler'], ok: c => c.w.services.find(s => s.n === 'Spooler').st === 'Running' },
    ], debrief: 'Starting the service alone would have failed, because a disabled service cannot start. The event log told you what changed. The next question in real life is who changed it.' },
  { id: 'dns', setup: 'dns', title: 'The wrong GitHub', level: 'Intermediate', brief: 'The browser shows certificate warnings on github.com, but only on this PC. Other devices on the same network are fine. Something here is lying about addresses.',
    steps: [
      { t: 'See which address this PC uses for github.com.', sol: ['Resolve-DnsName github.com'], ok: c => seen(c, /10\.66\.66\.6/) },
      { t: 'Ask the DNS server directly and compare.', sol: ['nslookup github.com'], ok: c => seen(c, /140\.82\.121\.4/) },
      { t: 'Find the local file that overrides DNS.', sol: ['Get-Content C:\\Windows\\System32\\drivers\\etc\\hosts'], ok: c => seen(c, /10\.66\.66\.6 +github/) },
      { t: 'Remove the bad lines (admin). Keep the rest of the file.', sol: ["!$h = 'C:\\Windows\\System32\\drivers\\etc\\hosts'", "!(Get-Content $h) -notmatch '10\\.66\\.66\\.6' | Set-Content $h"], ok: c => { const h = c.w.find('C:\\Windows\\System32\\drivers\\etc\\hosts'); return !!h && !/10\.66\.66\.6/.test(h.c) && /localhost/.test(h.c); } },
      { t: 'Clear the DNS cache.', sol: ['ipconfig /flushdns'], ok: c => c.w.dnsFlushed },
    ], debrief: 'nslookup skips the hosts file and Resolve-DnsName does not, so comparing the two exposed the tampering. The certificate warning was the real protection: never click through one.' },
  { id: 'encoded', setup: 'encoded', title: 'The encoded command', level: 'Intermediate', brief: 'An alert says Word started PowerShell with an encoded command. The text was saved in C:\\Lab\\evidence. Work out what it does, without running it.',
    steps: [
      { t: 'Read the evidence notes.', sol: ['Get-Content C:\\Lab\\evidence\\readme.txt'], ok: c => seen(c, /UTF-16LE/) },
      { t: 'Decode suspicious.txt and reveal the flag.', sol: ['$b = Get-Content C:\\Lab\\evidence\\suspicious.txt', '[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($b))'], ok: c => seen(c, /flag\{base64-is-not-encryption\}/) },
      { t: 'Find the process creation event (4688) and see which program started PowerShell.', sol: ["!Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4688} | Format-List Message"], ok: c => seen(c, /WINWORD/) },
      { t: 'Block the attacker’s server with an outbound firewall rule (admin).', sol: ["!New-NetFirewallRule -DisplayName 'Block C2' -Direction Outbound -RemoteAddress 203.0.113.66 -Action Block"], ok: c => c.w.rules.some(r => r.act === 'Block' && r.dir === 'Outbound' && r.ra === '203.0.113.66') },
    ], debrief: 'A document that starts PowerShell is almost never legitimate. The command would have downloaded a second stage. The Defender rule "Block Office applications from creating child processes" stops this whole class of attack.' },
  { id: 'ads', setup: 'ads', title: 'Hidden in plain sight', level: 'Intermediate', brief: 'Someone hid a message in C:\\Lab\\vault. The files look ordinary. NTFS can keep more than one stream of data in a file.',
    steps: [
      { t: 'List everything in the vault, including hidden files.', sol: ['Get-ChildItem C:\\Lab\\vault -Force'], ok: c => seen(c, /\.cache/) },
      { t: 'List the data streams of the files there.', sol: ['Get-Item C:\\Lab\\vault\\* -Stream *'], ok: c => seen(c, /secret/) },
      { t: 'Read the hidden stream.', sol: ['Get-Content C:\\Lab\\vault\\readme.txt -Stream secret'], ok: c => seen(c, /flag\{streams-run-deep\}/) },
      { t: 'Delete only that stream and keep the file.', sol: ['Remove-Item C:\\Lab\\vault\\readme.txt -Stream secret'], ok: c => { const n = c.w.find('C:\\Lab\\vault\\readme.txt'); return !!n && !n.ads?.secret; } },
    ], debrief: 'Explorer shows neither the stream nor its size. "dir /r" in Command Prompt also lists streams. Copying a file to a FAT or exFAT USB stick strips them.' },
  { id: 'corrupt', setup: 'corrupt', title: 'Windows Search is broken', level: 'Intermediate', brief: 'Search stopped working and its service will not start: "The specified module could not be found". System files look damaged. Repair Windows in the right order.',
    steps: [
      { t: 'As admin, try to start WSearch and read the error.', sol: ['!Start-Service WSearch'], ok: c => /module could not be found/.test(c.text) },
      { t: 'Repair the component store with DISM (admin).', sol: ['sudo DISM /Online /Cleanup-Image /RestoreHealth'], ok: c => c.w.dismRan },
      { t: 'Repair the system files (admin).', sol: ['sudo sfc /scannow'], ok: c => !c.w.corrupt },
      { t: 'Start the service.', sol: ['!Start-Service WSearch'], ok: c => c.w.services.find(s => s.n === 'WSearch').st === 'Running' },
    ], debrief: 'SFC copies good files from the component store, so the store has to be healthy first. Running SFC alone would have reported files it could not fix.' },
  { id: 'brute', setup: 'brute', title: 'Someone is at the door', level: 'Advanced', brief: 'Remote Desktop was opened "just for the weekend". Now the PC behaves oddly. Find out whether someone got in, and close the way.',
    steps: [
      { t: 'Find the failed sign-ins (4625) in the Security log.', sol: ["!Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4625}"], ok: c => c.ran.includes('Get-WinEvent') && c.objs.length > 10 && c.objs.every(o => o.props?.Id === 4625 || /4625|failed/.test(toStr(o))) },
      { t: 'Check whether the attacker’s address, 203.0.113.66, ever succeeded (4624).', sol: ["!Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4624; Data='203.0.113.66'} | Format-List"], ok: c => /4624/.test(c.line) && seen(c, /203\.0\.113\.66/) && !/failed to log on/.test(c.text) },
      { t: 'Turn the firewall back on for the Public profile (admin).', sol: ['!Set-NetFirewallProfile -Profile Public -Enabled True'], ok: c => c.w.fw.Public },
      { t: 'Disable the Remote Desktop firewall rule (admin).', sol: ["!Disable-NetFirewallRule -DisplayName 'Remote Desktop*'"], ok: c => c.w.rules.filter(r => r.port === 3389 && r.act === 'Allow').every(r => !r.on) },
      { t: 'Refuse Remote Desktop connections in the registry: set fDenyTSConnections to 1 (admin).', sol: ["!Set-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server' fDenyTSConnections 1"], ok: c => c.w.find('HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server').v.get('fdenytsconnections').v == 1 },
    ], debrief: 'Logon type 10 means Remote Desktop. Twenty-six failures and then a success means a password was guessed. In real life you would now treat the account and the PC as compromised: change passwords from another device and check for persistence.' },
  { id: 'harden', setup: 'harden', title: 'Harden this PC', level: 'Advanced', brief: 'An audit failed this machine on six points. You get the findings but not the commands. Start by elevating the terminal.',
    steps: [
      { t: 'The firewall is off for one network profile. Turn it on.', sol: ['!Set-NetFirewallProfile -All -Enabled True'], ok: c => Object.values(c.w.fw).every(Boolean) },
      { t: 'The Guest account is enabled. Disable it.', sol: ['!Disable-LocalUser Guest'], ok: c => !c.w.users.find(u => u.n === 'Guest')?.on },
      { t: 'SMBv1 is enabled. Remove it.', sol: ['!Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol'], ok: c => c.w.features.SMB1Protocol === 'Disabled' },
      { t: 'Remote Registry is running. Stop it and make sure it cannot start.', sol: ['!Stop-Service RemoteRegistry', '!Set-Service RemoteRegistry -StartupType Disabled'], ok: c => { const s = c.w.services.find(k => k.n === 'RemoteRegistry'); return s.st === 'Stopped' && s.start === 'Disabled'; } },
      { t: 'Defender ignores potentially unwanted apps. Turn that protection on.', sol: ['!Set-MpPreference -PUAProtection Enabled'], ok: c => c.w.mp.pua === 1 },
      { t: 'LSA protection is off. Set RunAsPPL to 1.', sol: ['!Set-ItemProperty HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Lsa RunAsPPL 1'], ok: c => c.w.find('HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Lsa').v.get('runasppl').v == 1 },
    ], debrief: 'Six small settings, and each closes a route that real attacks use. In a company you would push these with Group Policy or Intune and check them automatically.' },
  { id: 'intruder', setup: 'intruder', title: 'Intruder', level: 'Expert', brief: 'This PC is compromised. A program is calling out, something restarts it after every reboot, and the antivirus stays silent. Find every foothold and remove it. Miss one and the attacker comes back.',
    steps: [
      { t: 'Find the established connection to an unusual port and note its process ID.', sol: ['Get-NetTCPConnection -State Established'], ok: c => seen(c, /4444/) },
      { t: 'Identify that process and the file it runs from.', sol: ['Get-Process -Id 6666 | Format-List Name, Path, CommandLine'], ok: c => seen(c, /Public\\Libraries\\svch0st/) },
      { t: 'Stop the process.', sol: ['Stop-Process -Id 6666'], ok: c => !c.w.procs.some(p => p.path === X) },
      { t: 'Remove its autostart entry from the registry.', sol: ['Remove-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run -Name WindowsUpdater'], ok: c => !c.w.find('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').v.has('windowsupdater') },
      { t: 'Find and delete the scheduled task that would bring it back (admin).', sol: ['Get-ScheduledTask | Format-List TaskName, Actions', '!Unregister-ScheduledTask -TaskName EdgeSyncHelper'], ok: c => !c.w.tasks.some(t => t.n === 'EdgeSyncHelper') },
      { t: 'Remove the account the attacker created (admin).', sol: ['Get-LocalGroupMember Administrators', '!Remove-LocalUser svc_support'], ok: c => !c.w.users.some(u => u.n === 'svc_support') },
      { t: 'Undo the changes to Defender: remove the exclusion and turn real-time protection on (admin).', sol: ["!Remove-MpPreference -ExclusionPath 'C:\\Users\\Public'", '!Set-MpPreference -DisableRealtimeMonitoring $false'], ok: c => !c.w.mp.excl.length && c.w.mp.rt },
      { t: 'Record the file’s SHA256 hash as evidence, then delete the file.', sol: [`Get-FileHash ${X}`, `Remove-Item ${X}`], ok: c => !c.w.find(X) },
    ], debrief: 'You checked the network, processes, Run keys, tasks, accounts and Defender: the same tour a responder makes. On a real PC with a confirmed intruder, the only sure fix is to back up data, reinstall Windows and change passwords from a clean device, because you cannot prove you found everything.' },
];
