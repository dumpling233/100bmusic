// Bind a single LAN interface. Never expose a development filesystem on 0.0.0.0.
export function lanAddress(interfaces, preferred) {
  const addresses = []
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const { family, address, internal } of entries ?? []) {
      if (internal || family !== 'IPv4' || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) continue
      if (preferred === address) return address
      if (/vEthernet|WSL|Docker|Tailscale|VMware|VirtualBox|VPN|tun\d|tap\d|^br-|^veth/i.test(name)) continue
      addresses.push(address)
    }
  }
  if (preferred || addresses.length !== 1)
    throw new Error('请使用 npm run preview:lan -- <本机局域网 IPv4> 指定网卡。候选地址 ' + (addresses.join('、') || '暂无'))
  return addresses[0]
}
