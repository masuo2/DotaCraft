import fs from 'node:fs'
import path from 'node:path'
import {crc32} from 'node:zlib'

const sizes=[32,48,72,96]
function readBmp(file){
  const b=fs.readFileSync(file),off=b.readUInt32LE(10),width=b.readUInt32LE(18)
  const n=file.endsWith('_vsz3.bmp')?96:32
  if(!width||b.readInt32LE(22)!==width||b.readUInt16LE(28)!==32||b.length<off+width*width*4)throw Error('Непідтримуваний BMP')
  const pixels=Buffer.alloc(n*n*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const from=off+4*((width-1-Math.floor((y+.5)*width/n))*width+Math.floor((x+.5)*width/n)),to=4*(y*n+x)
    pixels.writeUInt32LE(b.readUInt32LE(from),to)
    pixels[to]=b[from+2];pixels[to+2]=b[from]
  }
  return {n,rgba:pixels.toString('base64')}
}
function dib(data,n,icon){
  const length=n*n*4
  if(data.length!==length)throw Error('Хибний розмір курсора')
  const b=Buffer.alloc(40+length+(icon?n*n/8:0))
  b.writeUInt32LE(40);b.writeUInt32LE(n,4);b.writeUInt32LE(icon?n*2:n,8)
  b.writeUInt16LE(1,12);b.writeUInt16LE(32,14);b.writeUInt32LE(length,20)
  for(let i=0;i<n*n;i++){
    const a=4*((n-1-Math.floor(i/n))*n+i%n),p=40+i*4
    b[p]=data[a+2];b[p+1]=data[a+1];b[p+2]=data[a];b[p+3]=data[a+3]
    if(icon&&!data[a+3])b[40+length+(i>>3)]|=128>>(i%8)
  }
  return b
}
function bmp(data,n){
  const pixels=dib(data,n,false),head=Buffer.alloc(14)
  head.write('BM');head.writeUInt32LE(14+pixels.length,2);head.writeUInt32LE(54,10)
  return Buffer.concat([head,pixels])
}
function chunk(name,data){
  const head=Buffer.alloc(8)
  head.write(name);head.writeUInt32LE(data.length,4)
  return Buffer.concat([head,data,Buffer.alloc(data.length%2)])
}
function ani(data,x,y){
  const frame=dib(data,32,true),entry=Buffer.alloc(22),info=Buffer.alloc(36)
  entry.writeUInt16LE(2,2);entry.writeUInt16LE(1,4)
  entry[6]=entry[7]=32;entry.writeUInt16LE(x,10);entry.writeUInt16LE(y,12)
  entry.writeUInt32LE(frame.length,14);entry.writeUInt32LE(22,18)
  ;[36,1,1,0,0,0,0,10,1].forEach((n,i)=>info.writeUInt32LE(n,4*i))
  const frames=Buffer.concat([Buffer.from('fram'),chunk('icon',Buffer.concat([entry,frame]))])
  return chunk('RIFF',Buffer.concat([Buffer.from('ACON'),chunk('anih',info),chunk('LIST',frames)]))
}
function zip(entries){
  const files=[],directory=[]
  let offset=0
  for(const [name,data] of entries){
    const str=Buffer.from(name),local=Buffer.alloc(30),central=Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(33,12)
    local.writeUInt32LE(crc32(data),14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22)
    local.writeUInt16LE(str.length,26)
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);local.copy(central,6,4,30)
    central.writeUInt32LE(offset,42)
    files.push(local,str,data);directory.push(central,str)
    offset+=local.length+str.length+data.length
  }
  const end=Buffer.alloc(22),table=Buffer.concat(directory)
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10)
  end.writeUInt32LE(table.length,12);end.writeUInt32LE(offset,16)
  return Buffer.concat([...files,table,end])
}
export function cursorLibrary(game){
  const folder=path.join(game,'dota/resource/cursor')
  const entries={},names=new Set(fs.readdirSync(folder))
  const res=fs.readFileSync(path.join(folder,'cursor.res'),'utf8')
  const pattern=/\b(cursor_\w+)\s*\{\s*"hotx"\s*"(\d+)"\s*"hoty"\s*"(\d+)"\s*\}/gi
  const spots=new Map(Array.from(res.matchAll(pattern),m=>[m[1],[+m[2],+m[3]]]))
  for(const file of names){
    const match=/^(cursor_[a-z_]+?)(?:_vsz0)?\.bmp$/.exec(file)
    if(!match||/test|inivisible|invisible/.test(file))continue
    const name=match[1],multi=names.has(name+'_vsz3.bmp')
    const image=readBmp(path.join(folder,multi?name+'_vsz3.bmp':file))
    const hot=spots.get(name+'_vsz3')|| (spots.get(name)||[0,0]).map(v=>Math.round(v*image.n/32))
    entries[name]={...image,hot,sizes:multi?sizes:[32]}
  }
  function build(input){
    const files=[],changed=new Map()
    if(!Object.keys(input).length)throw Error('Збережи хоча б один курсор')
    for(const [name,drawn] of Object.entries(input)){
      if(!Object.hasOwn(entries,name))throw Error('Невідомий курсор')
      const {n,sizes:targets}=entries[name]
      if(!Array.isArray(drawn.hot)||drawn.hot.length!==2||drawn.hot.some(v=>!Number.isInteger(v)||v<0||v>=n))throw Error('Точка кліку за межами курсора')
      for(const [i,size] of targets.entries()){
        const data=Buffer.from(drawn[size],'base64')
        const hot=drawn.hot.map(v=>Math.min(size-1,Math.round(v*size/n)))
        const key=targets.length>1?name+'_vsz'+i:name
        files.push([key+'.bmp',bmp(data,size)])
        if(size===32){
          if(names.has(name+'.ani'))files.push([name+'.ani',ani(data,...hot)])
          changed.set(name,hot)
        }
        changed.set(key,hot)
      }
    }
    let text=res.replace(pattern,(line,key)=>{
      if(!changed.has(key))return line
      const [x,y]=changed.get(key);changed.delete(key)
      return key+'\n\t{\n\t\t"hotx" "'+x+'"\n\t\t"hoty" "'+y+'"\n\t}'
    })
    const extra=Array.from(changed,([key,[x,y]])=>'\t'+key+' { "hotx" "'+x+'" "hoty" "'+y+'" }').join('\n')
    text=text.replace(/}\s*$/,extra+'\n}\n')
    files.push(['cursor.res',Buffer.from(text)])
    return zip(files.map(([name,data])=>['resource/cursor/'+name,data]))
  }
  return {entries,build}
}
