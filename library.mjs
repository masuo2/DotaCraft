// Готові скіни. Великі файли качаються з сайту автора лише тоді, коли їх вибрали, і звіряються за SHA-256.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {inflateRawSync} from 'node:zlib'

const site='https://opengameart.org/sites/default/files/'
const vroid=(id,name,file,size,sha256)=>({id,name,file:id+'.vrm',url:site+file+'.zip',size,sha256,author:'VRoid Project',license:'CC0',page:'https://opengameart.org/content/vroid-studio-cc0-models'})
export const skins=[
  {id:'armoured-maiden',name:'Armoured Maiden',file:'armoured-maiden.glb',local:'examples/anime-invoker.glb',author:'warpstar, 8sianDude',license:'CC BY 4.0',page:'https://sketchfab.com/3d-models/armoured-maiden-3d-preview-for-gmod-fbb1cd1ced12430ba0ee8d67a6d0a7db'},
  vroid('darkness','Darkness','avatarsample_d_darkness',17205973,'330ab409443e5144daba925fd9ac1e18b3b7c1fa4762ba6e8fa122a376027fa1'),
  vroid('sample-e','AvatarSample E','avatarsample_e',14959110,'3b6808e241102221625380d3e5d6911efb5cd484f290bfa16955e1b65856b6b1'),
  vroid('sample-f','AvatarSample F','avatarsample_f',11165899,'e187569ebb25b34800b28daf6d75680f8b8945811b368d8478660d8f2798ebd1'),
  vroid('sample-g','AvatarSample G','avatarsample_g',12244783,'3dc643aa55bf565512aa445775943b3ee93c71dc157b8ea8394863d494811b34'),
  vroid('sakurada','Sakurada Fumiriya','sakurada_fumiriya',15862898,'f3c53eea11398c7ed650d686a1e19e0823122068280ed4adc8105c9913e9fc66'),
  vroid('sendagaya','Sendagaya Shino','sendagaya_shino',11738036,'ff85ff42c1d041fd66dabdb36761a98557d7b55199f635769f3698a41c0a3696')
]
// В архіві одна модель. Беремо її зі списку в кінці ZIP.
export function unzipModel(b){
  let end=b.length-22
  while(end>=0&&b.readUInt32LE(end)!==0x06054b50)end--
  if(end<0)throw Error('Архів зі скіном пошкоджений.')
  for(let i=b.readUInt32LE(end+16),n=b.readUInt16LE(end+10);n>0;n--){
    if(b.readUInt32LE(i)!==0x02014b50)break
    const method=b.readUInt16LE(i+10),packed=b.readUInt32LE(i+20),size=b.readUInt32LE(i+24),name=b.readUInt16LE(i+28),at=b.readUInt32LE(i+42)
    if(/\.(vrm|glb)$/i.test(b.toString('utf8',i+46,i+46+name))&&size<100000000){
      const from=at+30+b.readUInt16LE(at+26)+b.readUInt16LE(at+28),raw=b.subarray(from,from+packed)
      const made=method===8?inflateRawSync(raw,{maxOutputLength:size}):raw
      if(made.length===size&&made.readUInt32LE(0)===0x46546c67)return made
    }
    i+=46+name+b.readUInt16LE(i+30)+b.readUInt16LE(i+32)
  }
  throw Error('Архів зі скіном пошкоджений.')
}
export function skinLibrary(folder,list=skins){
  const waiting=new Map(),progress=new Map(),place=s=>s.local||path.join(folder,s.file)
  async function download(s){
    let response
    try{response=await fetch(s.url,{signal:AbortSignal.timeout(900000),headers:{'User-Agent':'DotaCraft'}})}catch{}
    if(!response?.ok)throw Error('Не вдалося скачати скін. Перевір інтернет і спробуй ще раз.')
    const parts=[]
    let size=0
    try{
      for await(const part of response.body){
        size+=part.length
        if(size>s.size)break
        parts.push(part);progress.set(s.id,Math.floor(size/s.size*100))
      }
    }catch{throw Error('Не вдалося скачати скін. Перевір інтернет і спробуй ще раз.')}
    const zip=Buffer.concat(parts)
    if(size!==s.size||createHash('sha256').update(zip).digest('hex')!==s.sha256)throw Error('Скін скачався пошкодженим. Спробуй ще раз.')
    fs.mkdirSync(folder,{recursive:true})
    const file=place(s)
    fs.writeFileSync(file+'.part',unzipModel(zip));fs.renameSync(file+'.part',file)
  }
  return {
    list:()=>list.map(({id,name,author,license,page,size,file,local})=>({id,name,author,license,page,file,megabytes:size?Math.round(size/1048576):0,ready:!!local||fs.existsSync(path.join(folder,file)),progress:progress.get(id)})),
    async get(id){
      const s=list.find(s=>s.id===id)
      if(!s)throw Error('Такого скіна немає.')
      if(!fs.existsSync(place(s))){
        if(!waiting.has(id))waiting.set(id,download(s).finally(()=>{waiting.delete(id);progress.delete(id)}))
        await waiting.get(id)
      }
      return fs.readFileSync(place(s))
    }
  }
}
