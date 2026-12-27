import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {promisify} from 'node:util'
import {pack,unpack} from './vpk.mjs'
import {creature} from './creatures.mjs'

const run=promisify(execFile)
const flags=['-d','--gltf_export_format','glb','--gltf_export_materials','--gltf_textures_adapt','--gltf_export_animations']
const options={windowsHide:true,timeout:120000,maxBuffer:64000000}
export const modelPath=s=>typeof s==='string'&&s.length<=300&&/^(?:[\w.-]+\/)*[\w.-]+\.vmdl_c$/.test(s)&&!s.split('/').some(p=>/^\.+$/.test(p))

// Source2Viewer кладе текстури поруч із моделлю. Для браузера зручніший один файл.
export function embed(glb,readImage){
  const size=glb.readUInt32LE(12),json=JSON.parse(glb.toString('utf8',20,20+size))
  const chunk=20+size,parts=[]
  let length=0
  if(chunk+8<=glb.length){
    const bin=glb.subarray(chunk+8,chunk+8+glb.readUInt32LE(chunk))
    parts.push(bin);length=bin.length
  }
  const add=b=>{parts.push(b);length+=b.length}
  for(const image of json.images||[]){
    if(!image.uri||image.uri.startsWith('data:'))continue
    const data=readImage(path.basename(decodeURIComponent(image.uri)))
    if(length%4)add(Buffer.alloc(4-length%4))
    json.bufferViews??=[]
    delete image.uri
    image.mimeType='image/png';image.bufferView=json.bufferViews.length
    json.bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length})
    add(data)
  }
  if(length%4)add(Buffer.alloc(4-length%4))
  if(length){json.buffers??=[{}];json.buffers[0].byteLength=length}
  let text=Buffer.from(JSON.stringify(json))
  text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)])
  const word=(...n)=>{const b=Buffer.alloc(n.length*4);n.forEach((v,i)=>b.writeUInt32LE(v,i*4));return b}
  const tail=length?[word(length,0x004e4942),...parts]:[]
  return Buffer.concat([word(0x46546c67,2,20+text.length+(length?8+length:0),text.length,0x4e4f534a),text,...tail])
}
function readModel(folder,file){
  const glb=path.join(folder,file.replace(/\.vmdl_c$/,'.glb')),dir=path.dirname(glb)
  if(!fs.existsSync(glb))return
  const data=fs.readFileSync(glb)
  if(!JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12))).meshes?.length)return
  return embed(data,name=>fs.readFileSync(path.join(dir,name)))
}
// Стандартні речі героя: зброя, броня, волосся. Без них більшість моделей неповна.
export function defaultItems(text){
  const found={}
  for(const [,body] of text.matchAll(/\n\t\t"\d+"\r?\n\t\t\{([\s\S]*?)\n\t\t\}/g)){
    if(!/\n\t\t\t"prefab"\s+"default_item"/.test(body))continue
    const model=body.match(/\n\t\t\t"model_player"\s+"([^"]+\.vmdl)"/)?.[1]
    const slot=body.match(/\n\t\t\t"item_slot"\s+"([^"]+)"/)?.[1]||'weapon'
    const users=body.match(/\n\t\t\t"used_by_heroes"\s*\{([^}]*)\}/)?.[1]||''
    if(model)for(const [,key] of users.matchAll(/"npc_dota_hero_(\w+)"\s+"1"/g))(found[key]??=[]).push({slot,model})
  }
  return found
}
export function modelLibrary({game,pak,cache,vrf,heroes}){
  if(!vrf)throw Error('Потрібен Source2Viewer-CLI')
  const index=path.join(cache,'models.json'),folder=path.join(cache,'models')
  let items
  async function load(){
    if(!items){
      if(!fs.existsSync(index)){
        await run(vrf,['-i',pak,'-f','scripts/items/items_game.txt','-o',path.join(cache,'items_game.txt')],options)
        fs.writeFileSync(index,JSON.stringify(defaultItems(fs.readFileSync(path.join(cache,'items_game.txt'),'utf8'))))
      }
      items=JSON.parse(fs.readFileSync(index))
    }
    return items
  }
  async function parts(key){
    await load()
    const source=fs.readFileSync(path.join(cache,'scripts/npc/heroes/npc_dota_hero_'+key+'.txt'),'utf8')
    const body=source.match(/"Model"\s*"([^"]+\.vmdl)"/)?.[1]
    const wear=(items[key]||[]).filter(i=>!/persona|summon|ability|taunt|courier|ward|voice|loading|action/.test(i.slot)).map(i=>i.model)
    return [...new Set([body,...wear])].filter(Boolean).map(f=>f.toLowerCase()+'_c').filter(modelPath)
  }
  const weapons=async key=>((await load())[key]||[]).filter(i=>/weapon/.test(i.slot)).map(i=>i.model.toLowerCase()+'_c')
  const jobs=new Map()
  // Перший показ героя триває кілька секунд, далі модель береться з кешу.
  async function prepare(key){
    const out=path.join(folder,key),ready=path.join(out,'ready.json')
    if(fs.existsSync(ready))return JSON.parse(fs.readFileSync(ready))
    const one=creature(key),files=one?[one.file]:await parts(key),temp=fs.mkdtempSync(path.join(cache,'model-'))
    try{
      await run(vrf,['-i',pak,'-f',files.join(','),'-o',temp,...flags],{...options,cwd:temp})
      // Один збіг Source2Viewer пише просто в папку, а кілька зі шляхами.
      const made=files.map(f=>[f,readModel(temp,f)||readModel(temp,path.basename(f))]).filter(([,glb])=>glb)
      if(!made.length)throw Error('Не вдалося прочитати модель.')
      fs.mkdirSync(out,{recursive:true})
      made.forEach(([,glb],i)=>fs.writeFileSync(path.join(out,i+'.glb'),glb))
      const list=made.map(([f])=>f)
      fs.writeFileSync(ready,JSON.stringify(list))
      return list
    }finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})}
  }
  return {
    parts,weapons,
    // Замінювати дозволено лише стандартні речі героїв.
    async replaceable(){return new Set(Object.values(await load()).flat().map(i=>i.model.toLowerCase()+'_c').filter(modelPath))},
    hero(key){
      if(!creature(key)&&!heroes.some(h=>h.key===key))throw Error('Невідомий герой')
      if(!jobs.has(key))jobs.set(key,prepare(key).finally(()=>jobs.delete(key)))
      return jobs.get(key)
    },
    part(key,i){
      const file=path.join(folder,key,i+'.glb')
      return (creature(key)||heroes.some(h=>h.key===key))&&/^\d{1,2}$/.test(i)&&fs.existsSync(file)?fs.readFileSync(file):null
    },
    // Текстури, яких немає в моді, шукаються в грі, тому VPK тимчасово лежить поруч із нею.
    async fromMod(data,file){
      const files=unpack(data)
      if(!modelPath(file)||!files.has(file))throw Error('Цієї моделі немає в моді.')
      const temp=path.resolve(game,'dota_addons','dotacraft_'+randomBytes(8).toString('hex')),out=path.join(temp,'out')
      fs.mkdirSync(temp)
      try{
        const input=path.join(temp,'input.vpk')
        fs.writeFileSync(input,pack([...files].filter(([f])=>/\.(vmdl|vmesh|vanim|vagrp|vseq|vphys|vmat|vtex)_c$/.test(f))))
        await run(vrf,['-i',input,'-f',file,'-o',out,...flags],{...options,cwd:temp})
        const glb=readModel(temp,'out.vmdl_c')||readModel(out,file)||readModel(out,path.basename(file))
        if(!glb)throw Error('Не вдалося прочитати модель.')
        return glb
      }finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})}
    }
  }
}
