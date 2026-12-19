import { networkInterfaces } from 'node:os'
import { preview } from 'vite'
import { lanAddress } from './lan-address.mjs'

const host = lanAddress(networkInterfaces(), process.argv[2])
const server = await preview({
  preview: { host, port: 5187, strictPort: true, cors: false },
})
console.log('局域网试玩地址 http://' + host + ':5187/')
server.bindCLIShortcuts({ print: true })
