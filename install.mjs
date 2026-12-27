// Ставить готовий мод у папку мови Dota 2 і прибирає його. Чужих файлів не чіпає.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {unpack} from './vpk.mjs'
import {listVpk} from './particles.mjs'

const system=path.join(process.env.SystemRoot||'C:/Windows','System32')
const hash=b=>createHash('sha256').update(b).digest('hex')
const running=()=>/dota2\.exe/i.test(execFileSync(path.join(system,'tasklist.exe'),['/FI','IMAGENAME eq dota2.exe','/NH'],{windowsHide:true,encoding:'latin1',timeout:20000}))
// Блок {…} після ключа у файлі Steam.
function block(text,key){
  const at=text.search(new RegExp('"'+key+'"\\s*\\{'))
  if(at<0)return ''
  let i=text.indexOf('{',at),depth=0
  const from=i
  for(;i<text.length;i++){
    if(text[i]==='"'){for(i++;i<text.length&&text[i]!=='"';i++)if(text[i]==='\\')i++}
    else if(text[i]==='{')depth++
    else if(text[i]==='}'&&!--depth)return text.slice(from,i)
  }
  return ''
}
// Мова з параметрів запуску важливіша за мову гри у Steam.
export function gameLanguage(game,steam){
  try{
    steam??=execFileSync(path.join(system,'reg.exe'),['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],{windowsHide:true,encoding:'utf8',timeout:20000}).match(/REG_SZ\s+(.+)/)?.[1].trim()
    const users=path.join(steam,'userdata'),configs=fs.readdirSync(users).map(u=>path.join(users,u,'config/localconfig.vdf')).filter(f=>fs.existsSync(f)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)
    const options=configs.length?block(block(fs.readFileSync(configs[0],'utf8'),'apps'),'570').match(/"LaunchOptions"\s+"((?:[^"\\]|\\.)*)"/)?.[1]:''
    const own=options?.match(/(?:^|\s)-language\s+([a-z]+)/i)?.[1]
    if(own)return own.toLowerCase()
  }catch{}
  try{return fs.readFileSync(path.resolve(game,'../../../appmanifest_570.acf'),'utf8').match(/"language"\s+"([a-z]+)"/i)?.[1].toLowerCase()||'english'}catch{return 'english'}
}
export function installer(game,{language=()=>gameLanguage(game),isRunning=running}={}){
  const place=()=>path.join(game,'dota_'+language()),note=dir=>path.join(dir,'dotacraft.json')
  const read=dir=>{try{const n=JSON.parse(fs.readFileSync(note(dir),'utf8'));return /^pak\d\d_dir\.vpk$/.test(n.file)?n:null}catch{return null}}
  // Наш лише той файл, який досі збігається із записом.
  const mine=dir=>{const n=read(dir),file=n&&path.join(dir,n.file);return file&&fs.existsSync(file)&&hash(fs.readFileSync(file))===n.sha256?n:null}
  const closed=()=>{if(isRunning())throw Error('Спочатку закрий Dota 2, бо вона тримає файли модів.')}
  return {
    status(){const dir=place(),n=mine(dir);return {installed:n?.file||'',date:n?.date}},
    install(bytes){
      const names=[...unpack(bytes).keys()]
      if(!names.length)throw Error('У цьому VPK немає файлів.')
      const dir=place()
      if(!fs.existsSync(dir))throw Error('У твоєї мови гри немає папки для модів. Скачай VPK і додай його в Dota 2 Mod Manager.')
      closed()
      const old=mine(dir),used=fs.readdirSync(dir).map(f=>f.match(/^pak(\d\d)_/)?.[1]).filter(Boolean)
      const file=old?.file||Array.from({length:98},(_,i)=>String(i+2).padStart(2,'0')).filter(n=>!used.includes(n)).map(n=>'pak'+n+'_dir.vpk')[0]
      if(!file)throw Error('У папці Dota 2 не лишилося місця для моду.')
      const target=path.join(dir,file),temp=target+'.dotacraft'
      try{fs.writeFileSync(temp,bytes);fs.renameSync(temp,target)}finally{fs.rmSync(temp,{force:true})}
      fs.writeFileSync(note(dir),JSON.stringify({file,sha256:hash(bytes),date:new Date().toISOString()}))
      // Менший номер важливіший: такий мод перекриє наш.
      const ours=new Set(names),over=fs.readdirSync(dir).filter(f=>/^pak\d\d_dir\.vpk$/.test(f)&&f<file).filter(f=>{try{return listVpk(path.join(dir,f),n=>ours.has(n)).length}catch{return false}})
      return {file,folder:path.basename(dir),over}
    },
    remove(){
      const dir=place(),n=mine(dir)
      if(!n)throw Error('Мода з DotaCraft у грі немає.')
      closed()
      fs.rmSync(path.join(dir,n.file));fs.rmSync(note(dir),{force:true})
      return {file:n.file}
    }
  }
}
