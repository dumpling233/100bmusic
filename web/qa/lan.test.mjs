import { expect, it } from 'vitest'
import { lanAddress } from '../scripts/lan-address.mjs'

const nic = (address) => [{ family: 'IPv4', address, internal: false }]
const devices = {
  wlan: nic('192.168.1.20'),
  'vEthernet (WSL)': nic('172.18.10.1'),
  Tailscale: nic('100.70.20.10'),
  Meta: nic('198.18.0.1'),
  external: nic('203.0.113.10'),
}
it('只自动选单个局域网 IPv4，过滤虚拟网卡与公网地址', () => {
  expect(lanAddress(devices)).toBe('192.168.1.20')
  expect(() => lanAddress(devices, '0.0.0.0')).toThrow()
  expect(() => lanAddress(devices, '203.0.113.10')).toThrow()
  expect(() => lanAddress({})).toThrow()
})
it('多个局域网接口时必须指定本机地址', () => {
  const all = { ...devices, ethernet: nic('10.5.0.4') }
  expect(() => lanAddress(all)).toThrow()
  expect(lanAddress(all, '10.5.0.4')).toBe('10.5.0.4')
  expect(() => lanAddress(all, '192.168.1.21')).toThrow()
})
