import path from 'node:path'
import {crc32} from 'node:zlib'
import {createHash} from 'node:crypto'

// VPK v2 with inline file data. Group by extension, then directory.
export function pack(files){
  const tree=[],contents=[],groups=new Map()
  const put=str=>tree.push(Buffer.from((str||' ')+'\0'))
  const end=()=>tree.push(Buffer.from('\0'))
  for(const [file,data] of files){
    const {dir,name,ext}=path.posix.parse(file)
    if(!groups.has(ext))groups.set(ext,new Map())
    const folders=groups.get(ext)
    if(!folders.has(dir))folders.set(dir,[])
    folders.get(dir).push([name,data])
  }
  let offset=0
  for(const [ext,folders] of groups){
    put(ext.slice(1))
    for(const [dir,entries] of folders){
      put(dir)
      for(const [name,data] of entries){
        put(name)
        const entry=Buffer.alloc(18)
        entry.writeUInt32LE(crc32(data))
        entry.writeUInt16LE(0x7fff,6)
        entry.writeUInt32LE(offset,8)
        entry.writeUInt32LE(data.length,12)
        entry.writeUInt16LE(0xffff,16)
        tree.push(entry)
        contents.push(data)
        offset+=data.length
      }
      end()
    }
    end()
  }
  end()
  const index=Buffer.concat(tree)
  const header=Buffer.alloc(28)
  header.writeUInt32LE(0x55aa1234)
  header.writeUInt32LE(2,4)
  header.writeUInt32LE(index.length,8)
  header.writeUInt32LE(offset,12)
  header.writeUInt32LE(48,20)
  const md5=data=>createHash('md5').update(data).digest()
  const body=Buffer.concat([header,index,...contents,md5(index),md5(Buffer.alloc(0))])
  return Buffer.concat([body,md5(body)])
}

// Чужий файл може бути пошкодженим, тому кожна межа перевіряється.
export function unpack(b){
  const broken=()=>Error('Файл VPK пошкоджений або має невідомий формат.')
  if(b.length<13||b.readUInt32LE(0)!==0x55aa1234)throw broken()
  const version=b.readUInt32LE(4),start=version===1?12:version===2?28:0
  if(!start)throw broken()
  const data=start+b.readUInt32LE(8),files=new Map()
  if(data>b.length)throw broken()
  let i=start
  const str=()=>{
    const end=b.indexOf(0,i)
    if(end<0||end>=data)throw broken()
    const s=b.toString('utf8',i,end)
    i=end+1
    return s
  }
  const part=s=>s===' '?'':s
  for(let ext;ext=str();)for(let dir;dir=str();)for(let name;name=str();){
    if(i+18>data)throw broken()
    const preload=b.readUInt16LE(i+4),archive=b.readUInt16LE(i+6),offset=b.readUInt32LE(i+8),length=b.readUInt32LE(i+12)
    i+=18
    if(length&&archive!==0x7fff)throw Error('Цей VPK складається з кількох файлів. Потрібен мод одним файлом.')
    if(i+preload>data||data+offset+length>b.length)throw broken()
    const head=b.subarray(i,i+preload),body=length?b.subarray(data+offset,data+offset+length):Buffer.alloc(0)
    i+=preload
    files.set((part(dir)?part(dir)+'/':'')+part(name)+(part(ext)?'.'+part(ext):''),preload?Buffer.concat([head,body]):body)
  }
  return files
}
