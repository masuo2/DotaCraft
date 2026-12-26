// Встановлювач із маленькими локальними архівами: інтернет, Steam і Dota 2 не потрібні.
import {describe,test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {execFile,execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
const windows=process.platform==='win32'
const system=path.join(process.env.SystemRoot||'','System32')

test('офіційні завантаження закріплені за версією та SHA-256',()=>{
  const tools=JSON.parse(fs.readFileSync(path.join(root,'tools.json'),'utf8'))
  assert.deepEqual(Object.keys(tools),['node','vrf','ffmpeg'])
  for(const t of Object.values(tools)){
    assert.match(t.sha256,/^[0-9a-f]{64}$/)
    assert.match(t.url,/^https:\/\/(nodejs\.org\/dist|github\.com\/(ValveResourceFormat|GyanD))\//)
    assert.ok(t.url.includes(t.version))
  }
})

describe('встановлювач',{skip:!windows&&'лише Windows',concurrency:true,timeout:60000},()=>{
  let dir,server,origin,archive,hash,requests=[]
  before(async()=>{
    dir=fs.mkdtempSync(path.join(os.tmpdir(),'dotacraft-setup-'))
    fs.mkdirSync(path.join(dir,'zip/bin'),{recursive:true})
    fs.writeFileSync(path.join(dir,'zip/bin/tool.exe'),'fixture')
    execFileSync(path.join(system,'tar.exe'),['-a','-cf','tool.zip','-C','zip','bin'],{cwd:dir})
    archive=fs.readFileSync(path.join(dir,'tool.zip'))
    hash=createHash('sha256').update(archive).digest('hex')
    server=createServer((req,res)=>{
      requests.push(req.url)
      if(req.url.includes('missing'))return res.writeHead(404).end()
      res.end(archive)
    })
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    origin='http://127.0.0.1:'+server.address().port
  })
  after(()=>{server?.close();if(dir)fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})})

  function sandbox(name,change=()=>{}){
    const base=path.join(dir,name+' Користувач'),project=path.join(base,'проєкт'),steam=path.join(base,'Steam'),library=path.join(base,'Ігри')
    const game=path.join(library,'steamapps/common/dota 2 beta/game')
    for(const d of [project,path.join(steam,'steamapps'),path.join(game,'dota'),path.join(game,'bin/win64')])fs.mkdirSync(d,{recursive:true})
    fs.writeFileSync(path.join(game,'dota/pak01_dir.vpk'),'')
    fs.writeFileSync(path.join(game,'bin/win64/resourcecompiler.exe'),'')
    fs.writeFileSync(path.join(steam,'steamapps/libraryfolders.vdf'),
      `"libraryfolders" { "0" { "path" "Q:\\\\немає" } "1" { "path" "${library.replaceAll('\\','\\\\')}" } }`)
    fs.copyFileSync(path.join(root,'setup.ps1'),path.join(project,'setup.ps1'))
    const tools=Object.fromEntries(['node','vrf','ffmpeg'].map(id=>[id,{title:id,version:'1',megabytes:1,url:origin+'/'+name+'/'+id,sha256:hash,exe:'bin/tool.exe'}]))
    change(tools)
    fs.writeFileSync(path.join(project,'tools.json'),JSON.stringify(tools))
    const env={SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,PATHEXT:process.env.PATHEXT,PATH:system,DOTACRAFT_LANG:'uk',
      APPDATA:path.join(base,'Roaming'),LOCALAPPDATA:path.join(base,'Local')}
    const run=()=>new Promise(resolve=>execFile(path.join(system,'WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(project,'setup.ps1'),'-NoStart','-SteamPath',steam],
      {env,windowsHide:true},(err,stdout,stderr)=>resolve({code:err?err.code:0,out:stdout+stderr})))
    return {run,env,project,game,steam,tools:path.join(base,'Local/DotaCraft/tools'),asked:()=>requests.filter(u=>u.startsWith('/'+name+'/')).length}
  }

  test('завантажує все, а вдруге нічого не качає',async()=>{
    const s=sandbox('all'),first=await s.run()
    assert.equal(first.code,0,first.out)
    for(const [name,id] of [['NODE','node'],['VRF_CLI','vrf'],['FFMPEG','ffmpeg']])
      assert.ok(first.out.includes(name+'='+path.join(s.tools,id+'-1','bin')),first.out)
    assert.ok(first.out.includes('DOTA_GAME='+s.game),first.out)
    assert.deepEqual(fs.readdirSync(s.tools).sort(),['ffmpeg-1','node-1','vrf-1'])
    assert.equal(s.asked(),3)
    assert.equal((await s.run()).code,0)
    assert.equal(s.asked(),3)
  })

  test('відхиляє змінений файл і не лишає його на диску',async()=>{
    const s=sandbox('tampered',t=>t.node.sha256='0'.repeat(64)),r=await s.run()
    assert.equal(r.code,1)
    assert.match(r.out,/Контрольна сума/)
    assert.deepEqual(fs.readdirSync(s.tools),[])
  })

  test('без FFmpeg решта редактора доступна',async()=>{
    const s=sandbox('partial',t=>t.ffmpeg.url=origin+'/partial/missing'),r=await s.run()
    assert.equal(r.code,0,r.out)
    assert.match(r.out,/GIF і відео поки недоступний/)
    assert.deepEqual(fs.readdirSync(s.tools).sort(),['node-1','vrf-1'])
  })

  test('підказує про Workshop Tools і бере шляхи з .env',async()=>{
    const s=sandbox('dlc')
    fs.rmSync(path.join(s.game,'bin'),{recursive:true})
    const own=path.join(s.project,'мій vrf.exe')
    fs.writeFileSync(own,'')
    fs.writeFileSync(path.join(s.project,'.env'),'VRF_CLI="'+own+'"\n')
    const r=await s.run()
    assert.equal(r.code,0,r.out)
    assert.match(r.out,/Workshop Tools DLC/)
    assert.ok(r.out.includes('VRF_CLI='+own),r.out)
    assert.equal(s.asked(),2)
  })

  test('без Dota 2 пояснює, що робити, і нічого не качає',async()=>{
    const s=sandbox('nodota')
    fs.rmSync(s.game,{recursive:true})
    const r=await s.run()
    assert.equal(r.code,1)
    assert.match(r.out,/Не знайдено Dota 2/)
    assert.equal(s.asked(),0)
    s.env.DOTACRAFT_LANG='en'
    assert.match((await s.run()).out,/Dota 2 was not found/)
    s.env.DOTACRAFT_LANG='ru'
    assert.match((await s.run()).out,/Dota 2 не найдена/)
  })
})
