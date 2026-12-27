import fs from 'node:fs'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createServer} from 'node:net'
import {setTimeout as wait} from 'node:timers/promises'
import {crc32} from 'node:zlib'
import assert from 'node:assert/strict'
import path from 'node:path'

// Моно PCM 16 біт, 44,1 кГц, тон 440 Гц.
export function wav(seconds=1){
  const n=Math.round(44100*seconds),b=Buffer.alloc(44+n*2)
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16)
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(44100,24);b.writeUInt32LE(88200,28)
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40)
  for(let i=0;i<n;i++)b.writeInt16LE(Math.round(6000*Math.sin(i*2*Math.PI*440/44100)),44+i*2)
  return b
}

// Незалежне читання VPK 2 з перевіркою CRC32 і MD5.
export function readVpk(b){
  assert.equal(b.readUInt32LE(0),0x55aa1234)
  assert.equal(b.readUInt32LE(4),2)
  const treeSize=b.readUInt32LE(8),dataStart=28+treeSize,files=new Map()
  let i=28
  const str=()=>{const end=b.indexOf(0,i),s=b.toString('utf8',i,end);i=end+1;return s}
  for(let ext;ext=str();)for(let dir;dir=str();)for(let name;name=str();){
    const crc=b.readUInt32LE(i),offset=b.readUInt32LE(i+8),length=b.readUInt32LE(i+12)
    i+=18
    const data=b.subarray(dataStart+offset,dataStart+offset+length),file=dir+'/'+name+'.'+ext
    assert.equal(crc32(data),crc,'CRC '+file)
    files.set(file,data)
  }
  assert.equal(i,dataStart)
  assert.deepEqual(b.subarray(-16),createHash('md5').update(b.subarray(0,-16)).digest())
  return files
}

export async function until(check,what,timeout=30000){
  const end=Date.now()+timeout
  for(;;){
    const value=await check()
    if(value)return value
    if(Date.now()>end)throw Error('Не дочекався: '+what)
    await wait(100)
  }
}

export function freePort(){
  return new Promise((resolve,reject)=>{
    const s=createServer().once('error',reject)
    s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>resolve(port))})
  })
}

export async function launchChrome(exe,profile){
  const child=spawn(exe,['--headless=new','--mute-audio','--no-first-run','--disable-background-networking',
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required',
    '--user-data-dir='+profile,'--remote-debugging-pipe'],{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true})
  const closed=new Promise(resolve=>child.once('close',resolve))
  const pending=new Map(),errors=new Map(),downloads=[]
  let text='',id=0
  child.stdio[4].setEncoding('utf8').on('data',part=>{
    text+=part
    for(let end;(end=text.indexOf('\0'))>=0;text=text.slice(end+1)){
      const m=JSON.parse(text.slice(0,end))
      if(m.id){
        const {resolve,reject}=pending.get(m.id);pending.delete(m.id)
        if(m.error)reject(Error(m.error.message));else resolve(m.result)
      }else if(m.method==='Runtime.exceptionThrown')errors.get(m.sessionId)?.push(m.params.exceptionDetails.exception?.description)
      else if(m.method==='Browser.downloadProgress'&&m.params.state==='completed')downloads.push(m.params.guid)
    }
  })
  child.once('close',()=>{for(const {reject} of pending.values())reject(Error('Chrome закрився'))})
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    pending.set(++id,{resolve,reject})
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
  // Окремий контекст = окрема IndexedDB, тому сценарії не бачать змін один одного.
  async function open(url,folder,language='uk'){
    const {browserContextId}=await call('Target.createBrowserContext')
    const {targetId}=await call('Target.createTarget',{url:'about:blank',browserContextId,newWindow:true,width:1440,height:960})
    const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true})
    errors.set(sessionId,[])
    await call('Browser.setDownloadBehavior',{behavior:'allowAndName',browserContextId,downloadPath:folder,eventsEnabled:true})
    await call('Runtime.enable',{},sessionId)
    await call('Page.enable',{},sessionId)
    // Лише початкова мова: перемикач має працювати й після перезавантаження.
    await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.protocol==='http:'&&!localStorage.dotacraftLanguage)localStorage.dotacraftLanguage='${language}'`},sessionId)
    const run=async expression=>{
      const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId)
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text)
      return r.result.value
    }
    const see=(expression,timeout)=>until(()=>run(expression).catch(e=>{
      // Під час переходу старий контекст сторінки зникає.
      if(/context|navigat/i.test(e.message))return false
      throw e
    }),expression,timeout)
    const ready=()=>see("document.readyState==='complete'&&!!document.querySelector('#skillCover img')&&document.querySelector('#startStatus').textContent!==''")
    // Поки вікно проєктів працює, воно ігнорує натискання.
    const idle=()=>see("!document.querySelector('#projectsDialog.working')")
    return {
      run,see,idle,errors:errors.get(sessionId),
      async go(){await call('Page.navigate',{url},sessionId);await ready()},
      async reload(){
        await run('window.beforeReload=true')
        await call('Page.reload',{},sessionId)
        await see('!window.beforeReload');await ready()
      },
      async click(id){
        await see(`(e=>!!e&&!e.disabled)(document.getElementById(${JSON.stringify(id)}))`)
        await idle()
        await run(`document.getElementById(${JSON.stringify(id)}).click()`)
      },
      async file(id,name){
        await idle()
        const {root}=await call('DOM.getDocument',{},sessionId)
        const {nodeId}=await call('DOM.querySelector',{nodeId:root.nodeId,selector:'#'+id},sessionId)
        await call('DOM.setFileInputFiles',{nodeId,files:[path.resolve(name)]},sessionId)
      },
      mouse(type,x,y){return call('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1},sessionId)},
      async screenshot(){
        return Buffer.from((await call('Page.captureScreenshot',{format:'png'},sessionId)).data,'base64')
      }
    }
  }
  return {open,async close(){
    await Promise.race([call('Browser.close').catch(()=>{}),wait(3000)])
    if(child.exitCode===null)child.kill()
    await closed
  }}
}

const root=fileURLToPath(new URL('..',import.meta.url))
const chromeExe=[process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(f=>f&&fs.existsSync(f))
export const dota=process.env.DOTA_GAME||['D:/steam','C:/Program Files (x86)/Steam','D:/SteamLibrary','E:/SteamLibrary','F:/SteamLibrary','G:/SteamLibrary']
  .map(s=>s+'/steamapps/common/dota 2 beta/game').find(g=>fs.existsSync(g+'/dota/pak01_dir.vpk'))
export const missing=!chromeExe?'немає Chrome':!dota?'немає Dota 2':
  !fs.existsSync(path.join(dota,'bin/win64/resourcecompiler.exe'))?'немає Workshop Tools':false

// Один сервер і один Chrome на файл тестів, окрема сторінка на сценарій.
export async function startEditor(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dotacraft-test-')),port=await freePort(),origin='http://127.0.0.1:'+port
  let log='',chrome
  const server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,NO_OPEN:'1',NO_UPDATE_CHECK:'1',DOTACRAFT_PORT:String(port)},windowsHide:true})
  for(const s of [server.stdout,server.stderr])s.on('data',b=>log+=b)
  async function close(){
    await chrome?.close()
    if(server.exitCode===null){
      const closed=new Promise(r=>server.once('close',r))
      server.kill();await closed
    }
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200})
  }
  try{
    await until(async()=>{
      if(server.exitCode!==null)throw Error('Сервер не запустився\n'+log)
      return fetch(origin+'/dotacraft/status').then(r=>r.ok,()=>false)
    },'сервер',180000)
    chrome=await launchChrome(chromeExe,path.join(dir,'profile'))
  }catch(e){await close();throw e}
  async function page(name){
    const folder=path.join(dir,name)
    fs.mkdirSync(folder)
    const p=await chrome.open(origin,folder)
    await p.go()
    // Єдиний завершений файл у папці сценарію.
    p.download=async()=>{
      const file=await until(()=>fs.readdirSync(folder).find(f=>!f.endsWith('.crdownload')),'завантаження',15000)
      const full=path.join(folder,file)
      let size=-1
      await until(()=>{const now=fs.statSync(full).size,same=now>0&&now===size;size=now;return same},'повний файл')
      const data=fs.readFileSync(full)
      fs.unlinkSync(full)
      return data
    }
    p.build=async()=>{
      await p.click('build')
      const status=await p.see("(s=>/готовий|Помилка/.test(s)&&s)(document.querySelector('#startStatus').textContent)",150000)
      assert.match(status,/готовий/,status+'\n'+log)
      return readVpk(await p.download())
    }
    return p
  }
  return {dir,origin,page,close}
}

// Проста людина в Т-позі обличчям до +Z.
export const human={hips:[0,1,0],spine:[0,1.1,0],chest:[0,1.25,0],neck:[0,1.5,0],head:[0,1.6,0],floor:0}
for(const [side,x] of [['left',1],['right',-1]])for(const [k,p] of Object.entries({Shoulder:[.05,1.45,0],UpperArm:[.15,1.45,0],LowerArm:[.4,1.45,0],Hand:[.65,1.45,0],UpperLeg:[.1,.95,0],LowerLeg:[.1,.5,0],Foot:[.1,.08,0]}))human[side+k]=[p[0]*x,p[1],p[2]]
// Та сама людина файлом VRM 0: дивиться назад (-Z), на кожній кістці по трикутнику.
export function vrm(){
  const bones=Object.entries(human).filter(([k])=>k!=='floor'),bin=Buffer.alloc(36)
  ;[0,0,0,.05,0,0,0,.05,0].forEach((v,i)=>bin.writeFloatLE(v,i*4))
  const json={asset:{version:'2.0'},scene:0,scenes:[{nodes:bones.map((_,i)=>i)}],nodes:bones.map(([k,p])=>({name:k,translation:[-p[0],p[1],-p[2]],mesh:0})),
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[.05,.05,0]}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{byteLength:36}],
    extensionsUsed:['VRM'],extensions:{VRM:{humanoid:{humanBones:bones.map(([bone],node)=>({bone,node}))}}}}
  let text=Buffer.from(JSON.stringify(json));text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)])
  const u=(...n)=>{const b=Buffer.alloc(n.length*4);n.forEach((v,i)=>b.writeUInt32LE(v,i*4));return b}
  return Buffer.concat([u(0x46546c67,2,28+text.length+bin.length,text.length,0x4e4f534a),text,u(bin.length,0x004e4942),bin])
}
