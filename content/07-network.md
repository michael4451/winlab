@ Networking | See every connection your PC makes, and control it.
# net-basics | Addresses, gateways and DNS | 7
To reach a website your PC needs four things, normally supplied by **DHCP**:

| Setting | Job | Example |
|---|---|---|
| IP address | Your address | `192.168.1.42` |
| Subnet mask or prefix | Which addresses are local | `255.255.255.0` or `/24` |
| Default gateway | The way out, your router | `192.168.1.1` |
| DNS server | Turns names into addresses | `192.168.1.1` |

```ps
ipconfig /all
```
```ps
Get-NetIPConfiguration
```

`10.x`, `172.16`–`172.31` and `192.168.x` are private ranges, reused in every home. `169.254.x` means DHCP failed. `127.0.0.1` is always this PC.

**DNS lookup order:** local cache and the **hosts file** first, then the DNS server. The hosts file wins, which makes it handy for testing and attractive for attackers.

```ps
Resolve-DnsName github.com
Get-Content C:\Windows\System32\drivers\etc\hosts
```

! net-ip | Show the lab PC's IPv4 addresses.
$ Get-NetIPAddress -AddressFamily IPv4
! net-flush | Clear the DNS cache.
$ ipconfig /flushdns
? A PC has the address 169.254.10.7. What went wrong?
+ It got no answer from a DHCP server
- The DNS server is down
- The firewall blocked it
= Windows assigns itself a 169.254 address when DHCP does not reply.
# net-ports | Ports and connections | 7
An IP address finds the machine. A **port** finds the program on it.

| Port | Service | Port | Service |
|---|---|---|---|
| 22 | SSH | 443 | HTTPS |
| 53 | DNS | 445 | SMB file sharing |
| 80 | HTTP | 3389 | Remote Desktop |
| 135 | RPC | 5985/5986 | PowerShell remoting |

```ps
netstat -ano
```

**LISTENING** is a door this PC holds open. **ESTABLISHED** is a live conversation. The last column is the process ID. PowerShell can join the two:

```ps
Get-NetTCPConnection -State Established | Select-Object RemoteAddress, RemotePort, @{n='Process'; e={(Get-Process -Id $_.OwningProcess).ProcessName}}
```

`0.0.0.0` listens on all network cards. `127.0.0.1` listens only to this PC, so the network cannot reach it.

! port-listen | List the ports this PC is listening on.
$ Get-NetTCPConnection -State Listen
! port-owner | Find which process owns the connection to 20.190.160.14.
$ Get-Process -Id (Get-NetTCPConnection -RemoteAddress 20.190.160.14).OwningProcess
? A program listens on 127.0.0.1:8080. Who can connect?
- Anyone on the internet
- Anyone on the Wi-Fi
+ Only programs on this PC
= The loopback address never leaves the machine.
# net-trouble | Troubleshoot in order | 7
Work outward, one step at a time. The first failing step is your answer.

1. **Link:** `Get-NetAdapter` — is it Up?
2. **Address:** `ipconfig` — a real address, not 169.254?
3. **Router:** `ping 192.168.1.1`
4. **Internet:** `ping 1.1.1.1` — an address, so DNS is not involved
5. **Names:** `Resolve-DnsName example.com`
6. **Service:** `Test-NetConnection example.com -Port 443`

```ps
Test-NetConnection github.com -Port 443
```

If step 4 works and step 5 fails, it is DNS. It is often DNS.

`Test-NetConnection` with `-Port` beats ping, because many servers ignore ping while working perfectly.

**Reset kit**, from gentle to drastic: `ipconfig /flushdns`, `ipconfig /release` and `/renew`, `netsh winsock reset` followed by a restart, then Settings → Network reset.

! tr-port | Test whether example.com answers on port 443.
$ Test-NetConnection example.com -Port 443
! tr-adapter | Check whether your network adapters are up.
$ Get-NetAdapter
? ping 1.1.1.1 works, but websites do not open by name. What is broken?
- The cable
+ DNS
- The gateway
= Reaching an address proves link, IP and gateway are fine. Only name lookup is left.
# net-firewall | Windows Firewall | 6
The firewall has three **profiles**: Domain, Private (home) and Public (cafés). The default is sensible: block unrequested inbound traffic, allow outbound.

```ps
Get-NetFirewallProfile | Select-Object Name, Enabled
```
```ps
Get-NetFirewallRule -Direction Inbound | Select-Object DisplayName, Enabled, Action
```

Create a rule (admin):

```admin
New-NetFirewallRule -DisplayName 'Block SMB in' -Direction Inbound -LocalPort 445 -Protocol TCP -Action Block
```

When rules conflict, **block beats allow**.

> Never "fix" an app by turning the firewall off. Allow that one program or port, on the Private profile only, and scope it to an address if you can.

! fw-rule | As admin, create an inbound rule that blocks TCP port 3389.
$! New-NetFirewallRule -DisplayName 'Block RDP' -Direction Inbound -LocalPort 3389 -Protocol TCP -Action Block
? One rule allows port 445 and another blocks it. What happens?
- The newer rule wins
- It is allowed
+ It is blocked
= Explicit block rules take priority over allow rules.
# net-remote | Remote work: SSH and PowerShell remoting | 6
**SSH** is built in to Windows, as a client by default and as an optional server.

```real
ssh sam@server01
ssh-keygen -t ed25519
scp report.csv sam@server01:/home/sam/
```

Keys beat passwords: the private key never leaves your PC.

**PowerShell remoting** runs commands on many PCs and returns objects:

```real
Enable-PSRemoting -Force                       # on the target, as admin
Enter-PSSession -ComputerName web01            # interactive
Invoke-Command -ComputerName web01, web02 -ScriptBlock { Get-Service Spooler }
```

It uses WinRM on ports 5985 and 5986. Traffic is encrypted, and in a domain Kerberos handles sign-in. In PowerShell 7 it can run over SSH too: `Enter-PSSession -HostName server01`.

**Remote Desktop** gives a full screen. Never expose port 3389 to the internet. Use a VPN or a gateway, because exposed RDP is one of the most common ways ransomware crews get in.

! rem-local | Run a script block with Invoke-Command that returns the computer name.
$ Invoke-Command -ScriptBlock { hostname }
? What is the safest way to reach a home PC by Remote Desktop?
- Forward port 3389 on the router
+ Connect through a VPN first
- Use port 3390 and forward that
= Changing the port only slows scanners down by minutes.
