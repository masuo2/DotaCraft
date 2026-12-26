// Перевіряє справжній редактор і збірку. Потрібні Dota 2 з Workshop Tools, Source2Viewer і Chrome.
// Один сервер для всіх сценаріїв, щоб паралельний перший запуск не псував .cache.
import {describe,test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {decodeProject} from '../projects.mjs'
import {pack} from '../vpk.mjs'
import {freePort,launchChrome,readVpk,until,wav} from './helpers.mjs'

const root=fileURLToPath(new URL('..',import.meta.url))
const chromeExe=[process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(f=>f&&fs.existsSync(f))
const dota=process.env.DOTA_GAME||['D:/steam','C:/Program Files (x86)/Steam','D:/SteamLibrary','E:/SteamLibrary','F:/SteamLibrary','G:/SteamLibrary']
  .map(s=>s+'/steamapps/common/dota 2 beta/game').find(g=>fs.existsSync(g+'/dota/pak01_dir.vpk'))
const missing=!chromeExe?'немає Chrome':!dota?'немає Dota 2':
  !fs.existsSync(path.join(dota,'bin/win64/resourcecompiler.exe'))?'немає Workshop Tools':false
const ffmpeg=process.env.FFMPEG||'ffmpeg'
const noVideo=spawnSync(ffmpeg,['-version'],{windowsHide:true}).status!==0&&'немає FFmpeg'

describe('редактор',{skip:missing,concurrency:true,timeout:240000},()=>{
  let dir,server,chrome,origin,log=''
  before(async()=>{
    dir=fs.mkdtempSync(path.join(os.tmpdir(),'dotacraft-test-'))
    const port=await freePort()
    origin='http://127.0.0.1:'+port
    server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,NO_OPEN:'1',DOTACRAFT_PORT:String(port)},windowsHide:true})
    for(const s of [server.stdout,server.stderr])s.on('data',b=>log+=b)
    await until(async()=>{
      if(server.exitCode!==null)throw Error('Сервер не запустився\n'+log)
      return fetch(origin+'/dotacraft/status').then(r=>r.ok,()=>false)
    },'сервер',180000)
    chrome=await launchChrome(chromeExe,path.join(dir,'profile'))
  })
  after(async()=>{
    await chrome?.close()
    if(server&&server.exitCode===null){
      const closed=new Promise(r=>server.once('close',r))
      server.kill();await closed
    }
    if(dir)fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200})
  })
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

  test('API віддає каталог і відхиляє чужі запити',async()=>{
    const get=p=>fetch(origin+p).then(r=>r.json())
    const [list,layout,voices]=await Promise.all(['/list','/layout','/voices'].map(get))
    assert.ok(list.includes('blink'))
    assert.ok(layout.heroes.length>100)
    assert.ok(voices.axe.length&&voices['sfx:axe'].length)
    const russian=Object.values(voices).flat().find(g=>g.ruCount)
    if(russian){
      const r=await fetch(origin+'/listen/'+russian.lines[0])
      assert.equal(r.status,200)
      assert.equal(r.headers.get('content-language'),'ru')
    }
    assert.equal((await fetch(origin+'/.env')).status,404)
    assert.equal((await fetch(origin+'/listen/../../.env')).status,404)
    const post=headers=>fetch(origin+'/build',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:'{}'})
    assert.equal((await post({origin:'https://example.com'})).status,404)
    assert.equal((await post({origin})).status,500)
  })

  test('новий запуск замінює сервер іншої версії, а чужу програму не чіпає',async()=>{
    const start=(port,cmd)=>{
      const child=spawn(process.execPath,cmd,{cwd:root,env:{...process.env,NO_OPEN:'1',DOTACRAFT_PORT:String(port),DOTACRAFT_LANG:'uk'},windowsHide:true})
      child.log='';for(const s of [child.stdout,child.stderr])s.on('data',b=>child.log+=b)
      return child
    }
    // Старий сервер не має поля version. Другий удає DotaCraft, але називає чужий PID.
    const fake=pid=>['-e',"require('http').createServer((q,r)=>r.end(JSON.stringify({app:'DotaCraft',pid:"+pid+"}))).listen(process.env.DOTACRAFT_PORT,'127.0.0.1')"]
    const kids=[]
    try{
      await Promise.all([['process.pid',true],[process.pid,false]].map(async([pid,replaced])=>{
        const port=await freePort(),status=()=>fetch('http://127.0.0.1:'+port+'/dotacraft/status').then(r=>r.json(),()=>null)
        const old=start(port,fake(pid));kids.push(old)
        await until(status,'старий сервер')
        const next=start(port,['server.mjs']);kids.push(next)
        if(replaced){
          await until(async()=>(await status())?.pid===next.pid,'заміна сервера',60000)
          assert.match(next.log,/інша версія/)
          assert.ok((await status()).version)
          const again=start(port,['server.mjs']);kids.push(again)
          await until(()=>again.exitCode!==null,'повторний запуск',60000)
          assert.match(again.log,/вже працює/)
          assert.equal((await status()).pid,next.pid)
        }else{
          await until(()=>next.exitCode!==null,'відмова',60000)
          assert.equal(next.exitCode,1)
          assert.match(next.log,/зайнятий/)
          assert.equal(old.exitCode,null)
        }
      }))
    }finally{for(const k of kids)k.kill()}
  })

  test('іконки, портрети та звуки героя потрапляють у VPK',async()=>{
    const p=await page('hero')
    const sound=path.join(dir,'tone.wav')
    fs.writeFileSync(sound,wav())
    await p.click('openSkills')
    await p.click('hero-invoker')
    await p.click('spell:invoker_sun_strike-tile')
    await p.click('save')
    await p.see("document.querySelector('#save').textContent==='Оновити в моді'")
    await p.click('tabPortrait')
    await p.see("document.querySelectorAll('#grid button').length===3")
    await p.click('applyAll')
    await p.see("document.querySelector('#undoAll').hidden===false")
    await p.click('tabSfx')
    await p.run("var q=document.querySelector('#soundSearch');q.value='Sun Strike';q.dispatchEvent(new Event('input'))")
    await p.see("document.querySelectorAll('#voiceGroups button:not([hidden])').length>=2")
    await p.run("document.querySelector('#voiceGroups button:not([hidden])').click()")
    await p.file('voiceFile',sound)
    await p.click('saveVoice')
    await p.see("/звуки [1-9]/.test(document.querySelector('#startStatus').textContent)||document.querySelector('#removeVoice')?.hidden===false")
    await p.click('back');await p.click('myHeroes')
    await p.see("document.querySelectorAll('#heroGrid button').length===1")
    await p.reload()
    await p.see("/іконки героїв 4 · звуки [1-9]/.test(document.querySelector('#startStatus').textContent)")
    const files=[...(await p.build()).keys()]
    assert.ok(files.includes('panorama/images/spellicons/invoker_sun_strike_png.vtex_c'))
    assert.equal(files.filter(f=>/^panorama\/images\/heroes\/.*invoker_png\.vtex_c$/.test(f)).length,3)
    assert.ok(files.some(f=>f.startsWith('sounds/')&&f.endsWith('.vsnd_c')))
    assert.deepEqual(p.errors,[])
  })

  test('запис з мікрофона зберігається і потрапляє у VPK',async()=>{
    const p=await page('voice')
    await p.click('openSkills');await p.click('hero-axe');await p.click('openVoice')
    await p.see("document.querySelectorAll('#voiceGroups button').length>=9")
    // Для Axe немає російських реплік, тому редактор пропонує базову версію.
    if(await p.run("!document.querySelector('#baseVoice').hidden"))await p.click('baseVoice')
    else await p.run("document.querySelector('#originalVoice').load()")
    await p.see("document.querySelector('#originalVoice').duration>0")
    await p.click('record')
    await p.see("document.querySelector('#record').textContent.includes('упинити')")
    await new Promise(r=>setTimeout(r,1200))
    await p.click('record')
    await p.click('saveVoice')
    await p.see("/звуки [1-9]/.test(document.querySelector('#startStatus').textContent)")
    const files=[...(await p.build()).keys()]
    assert.ok(files.length>0&&files.every(f=>/^sounds\/vo\/axe\/\w+\.vsnd_c$/.test(f)),files.join())
    assert.deepEqual(p.errors,[])
  })

  test('серії вбивств і коментатор потрапляють у VPK',async()=>{
    const p=await page('announcer')
    const sound=path.join(dir,'announcer.wav')
    fs.writeFileSync(sound,wav())
    const press=label=>p.run("[...document.querySelectorAll('#voiceGroups button')].find(b=>b.textContent.startsWith('"+label+"')).click()")
    const take=async()=>{
      await p.file('voiceFile',sound)
      await p.see("!document.querySelector('#saveVoice').disabled")
    }
    await p.click('openKills')
    assert.ok(await p.run("document.querySelector('#packList').length")>20)
    assert.equal(await p.run("document.querySelector('#packList').value"),'kills:announcer_killing_spree')
    await press('Rampage')
    if(await p.run("!document.querySelector('#baseVoice').hidden"))await p.click('baseVoice')
    await p.see("document.querySelector('#originalVoice').duration>0")
    await take()
    // Незбережений дубль: відмова лишає той самий набір.
    await p.run("window.confirm=()=>false;(s=>{s.value='kills:announcer_dlc_axe_killing_spree';s.dispatchEvent(new Event('change'))})(document.querySelector('#packList'))")
    assert.equal(await p.run("document.querySelector('#packList').value"),'kills:announcer_killing_spree')
    await p.click('saveVoice')
    await p.see("/звуки 1 /.test(document.querySelector('#startStatus').textContent)")
    assert.match(await p.run("document.querySelector('#packList').selectedOptions[0].textContent"),/^✓/)
    await p.click('back')
    await p.see("!document.querySelector('#start').hidden&&document.querySelector('#announcerBar').hidden&&document.querySelector('#voiceStudio').hidden")
    await p.click('openAnnouncer')
    await press('Атака вежі')
    await take()
    await p.run("document.querySelector('#wholeGroup').click()")
    await p.click('saveVoice')
    await p.see("/звуки ([5-9]|[1-9][0-9]+) /.test(document.querySelector('#startStatus').textContent)")
    await p.reload()
    await p.see("/звуки ([5-9]|[1-9][0-9]+) /.test(document.querySelector('#startStatus').textContent)")
    const files=[...(await p.build()).keys()]
    assert.ok(files.includes('sounds/vo/announcer_killing_spree/announcer_kill_rampage_01.vsnd_c'),files.join())
    assert.ok(files.filter(f=>/^sounds\/vo\/announcer\/\w*twr_attack_\w+\.vsnd_c$/.test(f)).length>=5,files.join())
    assert.ok(files.every(f=>/^sounds\/vo\/announcer(_killing_spree)?\/\w+\.vsnd_c$/.test(f)),files.join())
    // Після коментатора розділ героїв працює як раніше.
    await p.click('openSkills');await p.click('hero-axe');await p.click('openVoice')
    await p.see("document.querySelector('#announcerBar').hidden&&document.querySelectorAll('#voiceGroups button').length>=9")
    await p.click('back');await p.see("!document.querySelector('#heroPicker').hidden")
    assert.deepEqual(p.errors,[])
  })

  test('готовий VPK імпортується, редагується і збирається без втрат',async()=>{
    const p=await page('vpk')
    const sound=path.join(dir,'vpk.wav'),mod=path.join(dir,'Чужий мод_dir.vpk')
    fs.writeFileSync(sound,wav())
    await p.click('openItems');await p.click('rapier-tile')
    await p.run("document.querySelector('#hue').value=300;document.querySelector('#hue').dispatchEvent(new Event('input'))")
    await p.click('save');await p.see("document.querySelector('#save').textContent==='Оновити в моді'")
    const picture=()=>p.run("(c=>Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data))(document.querySelector('#preview'))")
    const before=await picture()
    await p.click('back');await p.click('openKills')
    await p.file('voiceFile',sound);await p.see("!document.querySelector('#saveVoice').disabled");await p.click('saveVoice')
    await p.see("/звуки 1 /.test(document.querySelector('#startStatus').textContent)")
    await p.click('back');await p.click('home')
    await p.file('wallFile',path.join(root,'docs/start.png'))
    await p.see("/Фото готове/.test(document.querySelector('#wallStatus').textContent)")
    await p.click('showTop');await p.click('saveMenu')
    await p.see("/Меню додано/.test(document.querySelector('#startStatus').textContent)")
    const own=await p.build()
    // Файл, якого редактор не знає, і зіпсована іконка мають зберегтися побайтово.
    const model=Buffer.from('чужа модель'),damaged=Buffer.from('не текстура')
    // Арканна іконка й власний звук автора: справжні ресурси під назвами, яких немає в каталозі.
    const hook='panorama/images/spellicons/pudge/arcana/hook_png.vtex_c',claw='panorama/images/spellicons/pudge/arcana/claw_png.vtex_c',shout='sounds/weapons/hero/axe/custom_shout.vsnd_c'
    const icon=own.get('panorama/images/items/rapier_png.vtex_c'),audio=[...own].find(([f])=>f.endsWith('.vsnd_c'))[1]
    const extra=[[hook,icon],[claw,icon],[shout,audio],['models/heroes/axe/axe.vmdl_c',model],['panorama/images/items/blink_png.vtex_c',damaged]]
    fs.writeFileSync(mod,pack([...own,...extra]))

    await p.click('projects');await p.file('projectFile',mod)
    await p.see("/Імпортовано/.test(document.querySelector('#projectsStatus').textContent)",60000)
    assert.match(await p.run("document.querySelector('#projectsStatus').textContent"),/«Чужий мод».*Файлів у моді: \d+ \(картинки 5, звуки 2, моделі 1/)
    // Експорт у .dotacraft теж містить решту файлів мода.
    await p.idle();await p.run("[...document.querySelectorAll('.project')].at(-1).querySelector('[data-action=export]').click()")
    const exported=await decodeProject(new Blob([await p.download()]))
    assert.deepEqual([Object.keys(exported.items),exported.rest.count,Object.keys(exported.recordings).length,exported.menu.hideTop,exported.menu.hideBottom,!!exported.menu.photo],[['rapier'],5,1,true,false,true])
    assert.deepEqual([Object.keys(exported.mod.icons).sort(),Object.keys(exported.mod.sounds),exported.mod.files.length],[['mod:spellicons/pudge/arcana/claw','mod:spellicons/pudge/arcana/hook'],['sounds/weapons/hero/axe/custom_shout'],own.size+5])
    await p.idle();await p.run("window.beforeMove=true;[...document.querySelectorAll('.project')].at(-1).querySelector('[data-action=open]').click()")
    await p.see("!window.beforeMove&&/^Для правки готово · предмети 1 · звуки 1 · меню$/.test(document.querySelector('#startStatus')?.textContent)")
    assert.match(await p.run("document.querySelector('#modContents').hidden+document.querySelector('#modFiles').textContent"),/^false[^]*моделі · 1models\/heroes\/axe\/axe\.vmdl_c/)
    await p.click('openItems');await p.click('rapier-tile')
    const after=await picture()
    assert.equal(after.length,before.length)
    assert.ok(after.reduce((n,v,i)=>n+Math.abs(v-before[i]),0)/after.length<6,'іконка змінилася')
    await p.click('back')
    const again=await p.build()
    assert.deepEqual([...again.keys()].sort(),[...own.keys(),...extra.map(([f])=>f)].sort())
    for(const [file,data] of extra)assert.ok(again.get(file).equals(data),'без правок змінився '+file)
    // Пропущені каталогом іконка і звук редагуються, а сусідні файли мода лишаються як були.
    await p.click('openModIcons');assert.equal(await p.run("document.querySelectorAll('.tile').length"),2)
    await p.click('mod:spellicons/pudge/arcana/hook-tile');await p.click('save')
    await p.see("document.querySelector('#save').textContent==='Оновити в моді'")
    await p.click('back');await p.click('openModSounds')
    assert.match(await p.run("document.querySelector('#originalVoice').src"),/^blob:/)
    await p.see("document.querySelector('#originalVoice').duration>.1")
    await p.file('voiceFile',sound);await p.see("!document.querySelector('#saveVoice').disabled");await p.click('saveVoice')
    await p.see("/Збережено для VPK/.test(document.querySelector('#voiceStatus').textContent)");await p.click('back')
    assert.equal(await p.run("document.querySelector('#startStatus').textContent"),'Для правки готово · предмети 1 · іконки мода 1 · звуки 2 · меню')
    const changed=await p.build()
    assert.deepEqual([...changed.keys()].sort(),[...again.keys()].sort())
    assert.deepEqual(extra.map(([f,data])=>changed.get(f).equals(data)),[false,true,false,true,true])
    // Власна правка важливіша за файл імпортованого мода.
    await p.click('openItems');await p.click('blink-tile');await p.click('save')
    await p.see("document.querySelector('#save').textContent==='Оновити в моді'")
    await p.click('back')
    assert.ok(!(await p.build()).get('panorama/images/items/blink_png.vtex_c').equals(damaged))

    fs.writeFileSync(mod,pack([...own]).subarray(0,5000))
    await p.click('projects');await p.file('projectFile',mod)
    await p.see("/пошкоджений/.test(document.querySelector('#projectsStatus').textContent)")
    assert.equal(await p.run("document.querySelectorAll('.project').length"),2)
    assert.deepEqual(p.errors.filter(e=>!/500/.test(e)),[])
    assert.equal((await fetch(origin+'/import-vpk',{method:'POST',headers:{origin:'https://example.com'},body:'x'})).status,404)
  })

  test('курсори зберігаються в окремий ZIP',async()=>{
    const p=await page('cursor')
    await p.click('openCursors')
    await p.see("document.querySelectorAll('#grid button').length>10")
    await p.run("document.querySelector('#hotX').value=12;document.querySelector('#hotY').value=15")
    await p.click('save')
    await p.see("document.querySelectorAll('#grid .changed').length===1")
    await p.click('cursorDownload')
    const zip=await p.download()
    assert.equal(zip.toString('latin1',0,2),'PK')
    assert.ok(zip.includes('resource/cursor/cursor.res'))
    assert.deepEqual(p.errors,[])
  })

  test('проєкти ізольовані, а експорт повертає видалений проєкт',async()=>{
    const p=await page('projects')
    const status=text=>p.see("document.querySelector('#startStatus').textContent.includes("+JSON.stringify(text)+")")
    const saved=()=>p.see("document.querySelector('#save').textContent==='Оновити в моді'")
    const press=async(name,action)=>{await p.idle();return p.run(`[...document.querySelectorAll('.project')].find(r=>r.querySelector('input').value===${JSON.stringify(name)}).querySelector('[data-action=${action}]').click()`)}
    const rows=n=>p.see("document.querySelectorAll('.project').length==="+n)
    const moved=async action=>{await p.run('window.beforeMove=true');await action();await p.see("!window.beforeMove&&document.querySelector('#projects')?.disabled===false");await p.run('window.confirm=()=>true')}
    // Дані з версії без проєктів, зокрема найстаріші з localStorage.
    const db=work=>p.run(`new Promise((ok,no)=>{const r=indexedDB.open('ItemTint');r.onsuccess=()=>{const t=r.result.transaction('project','readwrite'),s=t.objectStore('project');let out;(${work})(s,v=>out=v);t.oncomplete=()=>{r.result.close();ok(out)};t.onabort=()=>no(t.error)}})`)
    await db("s=>s.clear()")
    await p.run("localStorage.setItem('itemtint1',JSON.stringify({blink:[10,50,100]}))")
    await p.reload();await status('предмети 1')
    // Ресурс, якого немає в поточній версії гри, має пережити наступне збереження.
    await db("s=>{s.delete('projects');s.put({blink:[10,50,100],removed_item:[1,2,100]},'items')}")
    await p.reload();await status('предмети 1')
    await p.click('openItems');await p.click('heart-tile');await p.click('save');await saved()
    assert.deepEqual(await db("(s,out)=>{s.get('items').onsuccess=e=>out(Object.keys(e.target.result).sort())}"),['blink','heart','removed_item'])
    // Збережений, але не змінений предмет не є чернеткою. Змінений є.
    await p.run("window.asked=0;window.confirm=()=>{asked++;return false}")
    await p.run("document.querySelector('#hue').value=300;document.querySelector('#hue').dispatchEvent(new Event('input'))")
    await p.click('projects');await rows(1);await p.click('newProject')
    await p.see('asked===1')
    await p.click('save')
    await p.run("window.confirm=()=>{throw Error('Зайве попередження про чернетки')}")
    await moved(()=>p.click('newProject'))
    await status('предмети 0')

    await p.click('openItems');await p.click('rapier-tile');await p.click('save');await saved()
    await p.click('back');await p.click('openSkills');await p.click('hero-axe');await p.click('openVoice')
    const sound=path.join(dir,'project.wav')
    fs.writeFileSync(sound,wav())
    await p.file('voiceFile',sound);await p.click('saveVoice');await status('звуки 1')
    await p.click('projects');await rows(2)
    await p.run("(i=>{i.value='Мій / тест';i.dispatchEvent(new Event('change'))})(document.querySelector('.project.active input'))")
    await p.see("document.querySelector('#projectName').textContent==='Мій / тест'")
    await press('Мій / тест','export')
    const file=await p.download(),content=await decodeProject(new Blob([file]))
    assert.deepEqual([content.name,Object.keys(content.items),Object.keys(content.recordings).length],['Мій / тест',['rapier'],1])

    await moved(()=>press('Мій мод','open'))
    await status('предмети 2');await status('звуки 0')
    await p.click('projects');await rows(2)
    await press('Мій / тест','remove');await rows(1)
    const full=path.join(dir,'project.dotacraft'),bad=path.join(dir,'bad.dotacraft')
    fs.writeFileSync(full,file);fs.writeFileSync(bad,file.subarray(0,file.length>>1))
    await p.file('projectFile',bad)
    await p.see("document.querySelector('#projectsStatus').textContent.includes('пошкоджений')")
    await p.file('projectFile',full);await rows(2)
    await press('Мій / тест','copy');await rows(3)
    await moved(()=>press('Мій / тест','open'))
    await status('предмети 1');await status('звуки 1')
    const files=[...(await p.build()).keys()]
    assert.equal(files.length,2,files.join())
    assert.ok(files.includes('panorama/images/items/rapier_png.vtex_c'))
    assert.deepEqual(p.errors,[])
  })

  test('мова перемикається всюди, а правки лишаються',async()=>{
    const p=await page('language')
    const visible=()=>p.run(`(()=>{
      const out=[],walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
      for(let n;n=walk.nextNode();)if(!n.parentElement.closest('script,style,#language,.project input'))out.push(n.data)
      for(const e of document.querySelectorAll('body *'))for(const a of ['title','aria-label','placeholder','alt'])if(e.id!=='language'&&e.getAttribute(a))out.push(e.getAttribute(a))
      return out.filter(s=>/[а-яіїєґ]/i.test(s))
    })()`)
    const change=async code=>{
      await p.run("window.beforeMove=true;window.confirm=()=>true;(s=>{s.value='"+code+"';s.dispatchEvent(new Event('change'))})(document.querySelector('#language'))")
      await p.see("!window.beforeMove&&document.querySelector('#projects')?.disabled===false&&document.documentElement.lang==='"+code+"'")
    }
    await p.click('openItems');await p.click('rapier-tile')
    await p.click('pixels');await p.click('addLayer')
    await p.click('save');await p.see("document.querySelector('#save').textContent==='Оновити в моді'")
    // Чернетка: відмова в попередженні не змінює мову.
    await p.run("window.confirm=()=>false;document.querySelector('#hue').value=300;document.querySelector('#hue').dispatchEvent(new Event('input'));(s=>{s.value='en';s.dispatchEvent(new Event('change'))})(document.querySelector('#language'))")
    assert.equal(await p.run("document.querySelector('#language').value+document.documentElement.lang"),'ukuk')
    for(const [code,items,layer] of [['en','items 1','Layer 2'],['ru','предметы 1','Слой 2']]){
      await change(code)
      assert.ok((await p.run("document.querySelector('#startStatus').textContent")).includes(items))
      const texts=[...await visible()]
      await p.click('openItems');await p.click('rapier-tile');await p.click('pixels')
      assert.ok((await p.run("document.querySelector('#layerList').textContent")).includes(layer))
      texts.push(...await visible())
      await p.click('shop');texts.push(...await visible());await p.run("document.querySelector('#shopDialog').close()")
      await p.click('back');await p.click('openCursors');texts.push(...await visible())
      await p.click('back');await p.click('home');texts.push(...await visible());await p.run("document.querySelector('#homeDialog').close()")
      for(const id of ['openKills','openAnnouncer']){await p.click(id);texts.push(...await visible());await p.click('back')}
      await p.click('projects');await p.see("document.querySelectorAll('.project').length===1");texts.push(...await visible());await p.run("document.querySelector('#projectsDialog').close()")
      await p.click('openSkills');await p.click('hero-axe');await p.click('tabPortrait')
      await p.see("document.querySelectorAll('#grid button').length===3");texts.push(...await visible())
      for(const tab of ['openVoice','tabSfx']){await p.click(tab);texts.push(...await visible())}
      // Назва проєкту — дані користувача, її не перекладаємо.
      const left=[...new Set(texts)].filter(s=>!s.includes('Мій мод')&&(code==='en'||/[іїєґ]/i.test(s)))
      assert.deepEqual(left,[],code)
    }
    await change('uk')
    assert.ok((await p.run("document.querySelector('#startStatus').textContent")).includes('предмети 1'))
    assert.deepEqual(p.errors,[])
  })

  test('GIF і MP4 стають фоном меню',{skip:noVideo},async()=>{
    const p=await page('movie')
    await p.click('home')
    for(const ext of ['gif','mp4']){
      const file=path.join(dir,'motion.'+ext)
      const made=spawnSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc=size=320x180:rate=12:duration=1','-pix_fmt',ext==='gif'?'rgb8':'yuv420p',file],{windowsHide:true,encoding:'utf8'})
      assert.equal(made.status,0,made.stderr)
      await p.file('movieFile',file)
      await p.see(`document.querySelector('#wallStatus').textContent.startsWith('motion.${ext} · WebM')`,120000)
      await p.see("document.querySelector('#wallVideo').videoWidth===1280")
    }
    await p.click('saveMenu')
    await p.see("document.querySelector('#startStatus').textContent.includes('Меню додано')")
    await p.reload()
    const files=await p.build()
    assert.ok(files.has('panorama/videos/dotacraft.webm'))
    assert.ok(files.has('panorama/layout/dashboard_background_manager.vxml_c'))
    assert.deepEqual(p.errors,[])
  })
})
