// Ефекти героїв у VPK гри: список файлів, їхні кольори й перефарбовані вихідні файли для компілятора.
import fs from 'node:fs'
import path from 'node:path'
import {execFile,execFileSync} from 'node:child_process'
import {promisify} from 'node:util'
import {colorsOf,hsv,isColor,parse,recolor} from './effects.mjs'

const run=promisify(execFile),root='particles/units/heroes/'
// У кількох героїв папка ефектів зветься інакше, ніж сам герой.
const other={drow_ranger:'hero_drow',naga_siren:'hero_siren',vengefulspirit:'hero_vengeful'}
const plain=s=>s.replace(/^hero_/,'').replaceAll('_','')
// Перелік файлів VPK потрібного виду, без читання самих файлів.
export function listVpk(file,wanted){
  const fd=fs.openSync(file,'r'),head=Buffer.alloc(28)
  let b
  try{
    fs.readSync(fd,head,0,28,0)
    if(head.readUInt32LE(0)!==0x55aa1234||head.readUInt32LE(4)!==2)throw Error('Не вдалося прочитати файли гри.')
    b=Buffer.alloc(head.readUInt32LE(8));fs.readSync(fd,b,0,b.length,28)
  }finally{fs.closeSync(fd)}
  const out=[]
  let i=0
  const str=()=>{const end=b.indexOf(0,i);if(end<0)throw Error('Не вдалося прочитати файли гри.');const s=b.toString('utf8',i,end);i=end+1;return s}
  for(let ext;ext=str();)for(let dir;dir=str();)for(let name;name=str();){
    i+=18+b.readUInt16LE(i+4)
    const f=(dir===' '?'':dir+'/')+name+'.'+ext
    if(wanted(f))out.push(f)
  }
  return out
}
export function effectLibrary({pak,cache,vrf,heroes}){
  const all=listVpk(pak,f=>f.endsWith('.vpcf_c')&&(f.startsWith(root)||f.startsWith('particles/status_fx/status_effect_')))
  const folders=[...new Set(all.filter(f=>f.startsWith(root)).map(f=>f.split('/')[3]))]
  const files=new Map()
  for(const {key} of heroes){
    const folder=other[key]||folders.find(d=>plain(d)===plain(key))
    if(!folder)continue
    const word=folder.replace('hero_','')
    files.set(key,all.filter(f=>f.startsWith(root+folder+'/')||f.startsWith('particles/status_fx/status_effect_'+word+'_')||f==='particles/status_fx/status_effect_'+word+'.vpcf_c'))
  }
  const place=key=>path.join(cache,'effects',key),waiting=new Map()
  async function unpackHero(key){
    if(!files.get(key)?.length)throw Error('У цього героя немає ефектів, які можна перефарбувати.')
    const folder=place(key),done=folder+'/ready'
    if(fs.existsSync(done))return folder
    if(!waiting.has(key))waiting.set(key,(async()=>{
      fs.rmSync(folder,{recursive:true,force:true});fs.mkdirSync(folder,{recursive:true})
      const parts=[...new Set(files.get(key).map(f=>f.startsWith(root)?root+f.split('/')[3]+'/':f))]
      await run(vrf,['-i',pak,'-f',parts.join(','),'-e','vpcf_c','-d','-o',folder],{cwd:folder,windowsHide:true,timeout:120000,maxBuffer:64000000})
      fs.writeFileSync(done,'')
      return folder
    })().finally(()=>waiting.delete(key)))
    return waiting.get(key)
  }
  const texts=(key,folder)=>files.get(key).map(f=>f.replace(/_c$/,'')).filter(f=>fs.existsSync(path.join(folder,f))).map(f=>[f,fs.readFileSync(path.join(folder,f),'utf8')])
  return {
    heroes:[...files].filter(([,list])=>list.length).map(([key])=>key),
    // Найпомітніші кольори героя: за ними в редакторі видно, що зміниться.
    async palette(key){
      const seen=new Map()
      let count=0
      for(const [,text] of texts(key,await unpackHero(key))){
        const list=colorsOf(text)
        if(list.length)count++
        for(const c of list){
          const [h,s,v]=hsv(c)
          if(s<.25||v<.25)continue
          const group=Math.round(h/24)%15+':'+(v>.65),g=seen.get(group)||{n:0,best:0}
          g.n++;if(s*v>g.best){g.best=s*v;g.color=c}
          seen.set(group,g)
        }
      }
      return {files:count,colors:[...seen.values()].sort((a,b)=>b.n-a.n).slice(0,12).map(g=>g.color)}
    },
    ready:unpackHero,
    // Кладе перефарбовані файли в папку збірки. Повертає назви готових файлів.
    write(key,color,src){
      if(!files.has(key)||!isColor(color))throw Error('Невідомий колір ефектів.')
      const made=[]
      for(const [file,text] of texts(key,place(key))){
        const next=recolor(text,parse(color))
        if(!next.changed)continue
        fs.mkdirSync(path.join(src,path.dirname(file)),{recursive:true})
        fs.writeFileSync(path.join(src,file),next.text)
        made.push(file)
      }
      return made
    }
  }
}
// Усі ефекти йдуть однією командою: окремо кожен чекав би на запуск компілятора.
export function compileEffects(src,exe,game){
  execFileSync(exe,['-nop4','-f','-nominidumps','-game',path.join(game,'dota'),'-r','-i',path.join(src,'particles')+path.sep+'*.vpcf'],{cwd:path.dirname(exe),maxBuffer:64000000,timeout:300000,windowsHide:true})
}
