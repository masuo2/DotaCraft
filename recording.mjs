import {t} from './i18n.mjs'

const $=id=>document.getElementById(id)
const rate=44100,limit=15

export async function pcm(blob){
  if(!blob.size||blob.size>32*1024*1024)throw Error(t('Вибери непорожній аудіофайл до 32 МБ.'))
  const ctx=new OfflineAudioContext(1,1,rate)
  const audio=await ctx.decodeAudioData(await blob.arrayBuffer())
  if(audio.duration>limit+.25)throw Error(t('Репліка довша за 15 секунд. Вибери коротшу.'))
  if(audio.duration<.1)throw Error(t('Запис надто короткий.'))
  const n=Math.min(rate*limit,audio.length)
  const buf=new ArrayBuffer(44+n*2),view=new DataView(buf)
  const text=(i,s)=>[...s].forEach((c,j)=>view.setUint8(i+j,c.charCodeAt(0)))
  const u16=(i,v)=>view.setUint16(i,v,true),u32=(i,v)=>view.setUint32(i,v,true)
  text(0,'RIFF');u32(4,36+2*n);text(8,'WAVEfmt ');u32(16,16)
  u16(20,1);u16(22,1);u32(24,rate);u32(28,rate*2)
  u16(32,2);u16(34,16);text(36,'data');u32(40,2*n)
  const channels=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i))
  let peak=0
  for(let i=0;i<n;i++){
    let sample=0
    for(const c of channels)sample+=c[i]/channels.length
    sample*=Math.min(1,i/120,(n-1-i)/320)
    peak=Math.max(peak,Math.abs(sample))
    view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,sample))*32767),true)
  }
  if(peak<.0001)throw Error(t('Звуку не чути. Перевір мікрофон або файл.'))
  return new Blob([buf],{type:'audio/wav'})
}
export function base64(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export async function voiceEditor(storage,refresh,modSounds={}){
  let soundMode=false,pack=null,rows=[]
  // Пояснення до технічних імен файлів коментатора.
  const parts=[[/_(yr|your)(_|\d|$)/,t('твоя команда')],[/_(enm|enemy)(_|\d|$)/,t('вороги')],[/_(rad|radiant)(_|\d|$)/,'Radiant'],[/_dire(_|\d|$)/,'Dire'],
    [/_top(_|\d|$)/,t('верхня лінія')],[/_mid(_|\d|$)/,t('центр')],[/_bot(_|\d|$)/,t('нижня лінія')]]
  const place=name=>pack?parts.filter(([re])=>re.test(name)).map(([,text])=>text+' · ').join(''):''
  const groups=await(await fetch('/voices')).json()
  // Звуки імпортованого мода: розділ на кожну папку, оригінал береться з самого мода.
  const folders=new Map()
  for(const id of Object.keys(modSounds).sort()){
    const label=id.split('/').slice(1,-1).join(' / ')||'sounds'
    if(!folders.has(label))folders.set(label,{label,lines:[],ruCount:0})
    folders.get(label).lines.push(id)
  }
  if(folders.size)groups['mod:sounds']=[...folders.values()]
  let modUrl
  const hasRu=h=>groups[h.key]?.some(g=>g.ruCount>0)
  const ruTotal=Object.values(groups).filter(rows=>rows.some(g=>g.ruCount)).length
  const valid=new Set(Object.values(groups).flatMap(rows=>rows.flatMap(g=>g.lines)))
  let saved=await storage('recordings')||{}
  let hero,group,take,stream,recorder,timer,url,epoch=0,locked=false,dirty=false
  const count=()=>Object.keys(saved).filter(k=>valid.has(k)).length
  const marked=h=>h.kind?groups[h.key].some(g=>g.lines.some(id=>saved[id])):[h.key,'sfx:'+h.key].some(key=>groups[key]?.some(g=>g.lines.some(id=>saved[id])))
  const status=msg=>$('voiceStatus').textContent=msg
  const input=$('variant'),player=$('newVoice'),original=$('originalVoice')
  const label=()=>$('wholeGroup').checked?group.lines:[input.value]
  const stopAudio=()=>{player.pause();original.pause()}
  original.onplay=()=>player.pause()
  player.onplay=()=>original.pause()
  original.onerror=()=>{if(original.hasAttribute('src'))status(t('Не вдалося прочитати оригінальну репліку.'))}
  function buttons(){
    $('saveVoice').disabled=locked||!take
    $('removeVoice').hidden=!label().some(id=>saved[id])
    $('removeVoice').disabled=locked
    $('record').disabled=locked&&!recorder
    $('record').textContent=recorder?t('■ Зупинити'):t('● Записати')
    $('record').classList.toggle('live',!!recorder)
    $('baseVoice').disabled=$('wholeGroup').disabled=input.disabled=$('importVoice').disabled=locked
    $('voiceGroups').querySelectorAll('button').forEach(b=>b.disabled=locked)
    original.controls=player.controls=!locked
  }
  function display(blob,unsaved=false){
    dirty=unsaved
    take=blob
    player.pause()
    if(url)URL.revokeObjectURL(url)
    url=null
    if(take){url=URL.createObjectURL(take);player.src=url}
    else{player.removeAttribute('src');player.load()}
    $('takeLabel').textContent=dirty?t('Новий дубль · ще не збережено'):take?t('Збережена репліка'):t('Твій дубль')
    buttons()
  }
  function selectLine(){
    stopAudio()
    const inMod=pack?.kind==='mod',localized=soundMode||inMod||input.selectedIndex<group.ruCount
    $('originalLabel').textContent=inMod?t('Оригінал із мода'):soundMode?t('Оригінальний звук'):localized?t('Оригінал Dota 2 · RU'):t('У російському архіві немає цього варіанта')
    $('baseVoice').hidden=localized
    original.hidden=!localized
    original.removeAttribute('src')
    if(modUrl)URL.revokeObjectURL(modUrl)
    modUrl=inMod?URL.createObjectURL(modSounds[input.value]):''
    if(localized)original.src=modUrl||(soundMode?'/base-voice/':'/listen/')+input.value
    original.load()
    $('wholeGroup').checked=false
    display(saved[input.value])
    $('soundHelp').textContent=inMod?t('Звук автора мода. Без заміни він увійде у VPK таким самим.'):soundMode?t('Один файл може звучати в кількох діях. Заміна діє скрізь, де використано цей файл.'):pack?t('Звучить, лише якщо в Dota 2 вибрано цей набір.'):t('Гра вибирає репліки з кількох варіантів. Для деяких героїв це звуки або свист.')
    status(group.shared?t('Цей звук також використовують інші герої. Заміна торкнеться і їх.'):t('Варіант {n} з {total} · зміни почують лише у твоєму клієнті.',{n:input.selectedIndex+1,total:group.lines.length}))
  }
  $('baseVoice').onclick=()=>{
    original.hidden=false
    $('baseVoice').hidden=true
    $('originalLabel').textContent=t('Базова версія · EN')
    original.src='/base-voice/'+input.value
    original.play().catch(()=>status(t('Не вдалося відтворити базову версію.')))
  }
  const clean=s=>s.toLowerCase().replace(/[ _.-]/g,'')
  const matchSound=row=>!soundMode||clean(row.label+' '+row.lines.join(' ')).includes(clean($('soundSearch').value))
  $('soundSearch').oninput=()=>{
    const buttons=[...$('voiceGroups').children]
    buttons.forEach((b,i)=>b.hidden=!matchSound(rows[i]))
    status(buttons.some(b=>!b.hidden)?t('Вибери звук зі списку'):t('Нічого не знайдено'))
  }
  function choose(g,id=g.lines[0]){
    group=g
    $('voiceGroups').replaceChildren(...rows.map(row=>{
      const b=document.createElement('button')
      b.hidden=!matchSound(row)
      b.textContent=t(row.label)+(row.ruCount?' · RU':'')
      b.classList.toggle('active',g===row)
      b.classList.toggle('used',row.lines.some(k=>saved[k]))
      b.onclick=()=>{if(g!==row&&discard())choose(row)}
      return b
    }))
    input.replaceChildren(...g.lines.map((k,i)=>new Option((saved[k]?'✓ ':'')+(pack?.kind==='mod'?'':(i<g.ruCount?'RU':t('Без RU'))+' · ')+(i+1)+' · '+place(k.split('/').pop())+k.split('/').pop(),k)))
    input.value=id
    input.dataset.prev=id
    $('wholeLabel').textContent=t('Усі варіанти дії «{name}» ({n})',{name:t(g.label),n:g.lines.length})
    selectLine()
  }
  function discard(){return !dirty||confirm(t('Залишити незбережений дубль і перейти далі?'))}
  input.onchange=()=>{
    if(!discard()){input.value=input.dataset.prev;return}
    input.dataset.prev=input.value;selectLine()
  }
  $('wholeGroup').onchange=buttons
  function closeMic(){
    clearInterval(timer)
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
  }
  function cancel(){
    epoch++
    if(recorder?.state==='recording')recorder.stop()
    recorder=null;closeMic();stopAudio()
    locked=false
  }
  function fail(e){
    status(e.name==='NotAllowedError'?t('Дозволь доступ до мікрофона в браузері або імпортуй аудіо.'):
      e.name==='NotFoundError'?t('Мікрофон не знайдено. Можна імпортувати аудіо.'):
      e.name==='EncodingError'?t('Не вдалося прочитати звук. Спробуй WAV або MP3.'):e.message)
  }
  async function processTake(blob,ticket){
    if(ticket!==epoch)return
    locked=true;buttons();status(t('Обробка звуку…'))
    try{
      const wav=await pcm(blob)
      if(ticket!==epoch)return
      display(wav,true)
      status(t('Тривалість {s} с · прослухай і збережи дубль.',{s:((wav.size-44)/88200).toFixed(1)}))
    }catch(e){if(ticket===epoch)fail(e)}
    finally{if(ticket===epoch){locked=false;buttons()}}
  }
  $('importVoice').onclick=()=>$('voiceFile').click()
  $('voiceFile').onchange=e=>{
    const file=e.target.files[0];e.target.value=''
    if(file&&!locked){stopAudio();processTake(file,++epoch)}
  }
  function stopRecording(){
    if(recorder?.state==='recording')recorder.stop()
    closeMic();recorder=null;buttons()
  }
  $('record').onclick=async()=>{
    if(recorder){stopRecording();return}
    if(locked)return
    stopAudio()
    const ticket=++epoch
    locked=true;buttons();status(t('Очікую доступ до мікрофона…'))
    try{
      const media=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
      if(ticket!==epoch){media.getTracks().forEach(t=>t.stop());return}
      stream=media
      const rec=recorder=new MediaRecorder(stream),chunks=[]
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      rec.onstop=()=>{
        if(ticket!==epoch)return
        closeMic();recorder=null
        processTake(new Blob(chunks,{type:rec.mimeType}),ticket)
      }
      rec.onerror=()=>{if(ticket===epoch){cancel();buttons();status(t('Помилка запису. Спробуй ще раз.'))}}
      rec.start()
      const start=performance.now()
      buttons();status(t('Іде запис · {s} / 15 с',{s:'0.0'}))
      timer=setInterval(()=>{
        const seconds=(performance.now()-start)/1000
        status(t('Іде запис · {s} / 15 с',{s:seconds.toFixed(1)}))
        if(seconds>=limit)stopRecording()
      },100)
    }catch(e){if(ticket===epoch){cancel();buttons();fail(e)}}
  }
  window.addEventListener('pagehide',cancel)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return
    if(recorder)stopRecording()
    else if(locked&&!stream&&$('voiceStatus').textContent===t('Очікую доступ до мікрофона…')){cancel();buttons();status(t('Запис скасовано'))}
  })
  async function commit(remove){
    const ids=label(),id=input.value,next={...saved}
    if(ids.length>1&&ids.some(k=>saved[k])&&!confirm(t('Змінити всі варіанти цієї дії, включно зі збереженими?')))return
    for(const k of ids)if(remove)delete next[k];else next[k]=take
    locked=true;buttons()
    try{
      await storage('recordings',next)
      saved=next;refresh()
      choose(group,id)
      status((remove?t('Повернуто оригінали'):t('Збережено для VPK'))+' · '+ids.length)
    }catch{status(t('Не вдалося зберегти дубль у браузері.'))}
    finally{locked=false;buttons()}
  }
  $('saveVoice').onclick=()=>commit(false)
  $('removeVoice').onclick=()=>commit(true)
  return {count,marked,status,hasRu,unsaved:()=>dirty,
    open(h,sfx=false){
      hero=h;soundMode=sfx;pack=h.kind?h:null
      rows=groups[(sfx?'sfx:':'')+h.key]
      $('soundHeading').textContent=pack?pack.name:sfx?t('Звуки здібностей і дій'):t('Основні репліки')
      $('soundSearch').hidden=!sfx
      $('soundSearch').value=''
      $('voiceStudio').hidden=false
      choose(!pack&&rows.find(g=>g.ruCount>0)||rows[0])
    },
    has:(h,sfx=false)=>!!groups[(sfx?'sfx:':'')+h.key]?.length,
    leave(){
      if(!discard())return false
      cancel();display(null);original.removeAttribute('src');original.load()
      $('voiceStudio').hidden=true
      return true
    },
    async export(){
      const clips=new Map()
      for(const [id,blob] of Object.entries(saved)){
        if(!valid.has(id))continue
        if(!clips.has(blob))clips.set(blob,[])
        clips.get(blob).push(id)
      }
      const out=[]
      for(const [blob,ids] of clips)out.push({ids,wav:await base64(blob)})
      return out
    }
  }
}
