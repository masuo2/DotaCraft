const $=id=>document.getElementById(id)
const rate=44100,limit=15

async function pcm(blob){
  if(!blob.size||blob.size>32*1024*1024)throw Error('Вибери непорожній аудіофайл до 32 МБ.')
  const ctx=new OfflineAudioContext(1,1,rate)
  const audio=await ctx.decodeAudioData(await blob.arrayBuffer())
  if(audio.duration>limit+.25)throw Error('Репліка довша за 15 секунд. Вибери коротшу.')
  if(audio.duration<.1)throw Error('Запис надто короткий.')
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
  if(peak<.0001)throw Error('Звуку не чути. Перевір мікрофон або файл.')
  return new Blob([buf],{type:'audio/wav'})
}
function base64(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export async function voiceEditor(storage,refresh){
  let soundMode=false,rows=[]
  const groups=await(await fetch('/voices')).json()
  const hasRu=h=>groups[h.key]?.some(g=>g.ruCount>0)
  const ruTotal=Object.values(groups).filter(rows=>rows.some(g=>g.ruCount)).length
  const valid=new Set(Object.values(groups).flatMap(rows=>rows.flatMap(g=>g.lines)))
  let saved=await storage('recordings')||{}
  let hero,group,take,stream,recorder,timer,url,epoch=0,locked=false,dirty=false
  const count=()=>Object.keys(saved).filter(k=>valid.has(k)).length
  const marked=h=>[h.key,'sfx:'+h.key].some(key=>groups[key]?.some(g=>g.lines.some(id=>saved[id])))
  const status=msg=>$('voiceStatus').textContent=msg
  const input=$('variant'),player=$('newVoice'),original=$('originalVoice')
  const label=()=>$('wholeGroup').checked?group.lines:[input.value]
  const stopAudio=()=>{player.pause();original.pause()}
  original.onplay=()=>player.pause()
  player.onplay=()=>original.pause()
  original.onerror=()=>{if(original.hasAttribute('src'))status('Не вдалося прочитати оригінальну репліку.')}
  function buttons(){
    $('saveVoice').disabled=locked||!take
    $('removeVoice').hidden=!label().some(id=>saved[id])
    $('removeVoice').disabled=locked
    $('record').disabled=locked&&!recorder
    $('record').textContent=recorder?'■ Зупинити':'● Записати'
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
    $('takeLabel').textContent=dirty?'Новий дубль · ще не збережено':take?'Збережена репліка':'Твій дубль'
    buttons()
  }
  function selectLine(){
    stopAudio()
    const localized=soundMode||input.selectedIndex<group.ruCount
    $('originalLabel').textContent=soundMode?'Оригінальний звук':localized?'Оригінал Dota 2 · RU':'У російському архіві немає цього варіанта'
    $('baseVoice').hidden=localized
    original.hidden=!localized
    original.removeAttribute('src')
    if(localized)original.src=(soundMode?'/base-voice/':'/listen/')+input.value
    original.load()
    $('wholeGroup').checked=false
    display(saved[input.value])
    $('soundHelp').textContent=soundMode?'Один файл може звучати в кількох діях. Заміна діє скрізь, де використано цей файл.':'Гра вибирає репліки з кількох варіантів. Для деяких героїв це звуки або свист.'
    status(group.shared?'Цей звук також використовують інші герої. Заміна торкнеться і їх.':'Варіант '+(input.selectedIndex+1)+' з '+group.lines.length+' · зміни почують лише у твоєму клієнті.')
  }
  $('baseVoice').onclick=()=>{
    original.hidden=false
    $('baseVoice').hidden=true
    $('originalLabel').textContent='Базова версія · EN'
    original.src='/base-voice/'+input.value
    original.play().catch(()=>status('Не вдалося відтворити базову версію.'))
  }
  const clean=s=>s.toLowerCase().replace(/[ _.-]/g,'')
  const matchSound=row=>!soundMode||clean(row.label+' '+row.lines.join(' ')).includes(clean($('soundSearch').value))
  $('soundSearch').oninput=()=>{
    const buttons=[...$('voiceGroups').children]
    buttons.forEach((b,i)=>b.hidden=!matchSound(rows[i]))
    status(buttons.some(b=>!b.hidden)?'Вибери звук зі списку':'Нічого не знайдено')
  }
  function choose(g,id=g.lines[0]){
    group=g
    $('voiceGroups').replaceChildren(...rows.map(row=>{
      const b=document.createElement('button')
      b.hidden=!matchSound(row)
      b.textContent=row.label+(row.ruCount?' · RU':'')
      b.classList.toggle('active',g===row)
      b.classList.toggle('used',row.lines.some(k=>saved[k]))
      b.onclick=()=>{if(g!==row&&discard())choose(row)}
      return b
    }))
    input.replaceChildren(...g.lines.map((k,i)=>new Option((saved[k]?'✓ ':'')+(i<g.ruCount?'RU':'Без RU')+' · '+(i+1)+' · '+k.split('/').pop(),k)))
    input.value=id
    input.dataset.prev=id
    $('wholeLabel').textContent='Усі варіанти дії «'+g.label+'» ('+g.lines.length+')'
    selectLine()
  }
  function discard(){return !dirty||confirm('Залишити незбережений дубль і перейти далі?')}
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
    status(e.name==='NotAllowedError'?'Дозволь доступ до мікрофона в браузері або імпортуй аудіо.':
      e.name==='NotFoundError'?'Мікрофон не знайдено. Можна імпортувати аудіо.':
      e.name==='EncodingError'?'Не вдалося прочитати звук. Спробуй WAV або MP3.':e.message)
  }
  async function processTake(blob,ticket){
    if(ticket!==epoch)return
    locked=true;buttons();status('Обробка звуку…')
    try{
      const wav=await pcm(blob)
      if(ticket!==epoch)return
      display(wav,true)
      status('Тривалість '+((wav.size-44)/88200).toFixed(1)+' с · прослухай і збережи дубль.')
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
    locked=true;buttons();status('Очікую доступ до мікрофона…')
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
      rec.onerror=()=>{if(ticket===epoch){cancel();buttons();status('Помилка запису. Спробуй ще раз.')}}
      rec.start()
      const start=performance.now()
      buttons();status('Іде запис · 0 / 15 с')
      timer=setInterval(()=>{
        const seconds=(performance.now()-start)/1000
        status('Іде запис · '+seconds.toFixed(1)+' / 15 с')
        if(seconds>=limit)stopRecording()
      },100)
    }catch(e){if(ticket===epoch){cancel();buttons();fail(e)}}
  }
  window.addEventListener('pagehide',cancel)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return
    if(recorder)stopRecording()
    else if(locked&&!stream&&$('voiceStatus').textContent.startsWith('Очікую')){cancel();buttons();status('Запис скасовано')}
  })
  async function commit(remove){
    const ids=label(),id=input.value,next={...saved}
    if(ids.length>1&&ids.some(k=>saved[k])&&!confirm('Змінити всі варіанти цієї дії, включно зі збереженими?'))return
    for(const k of ids)if(remove)delete next[k];else next[k]=take
    locked=true;buttons()
    try{
      await storage('recordings',next)
      saved=next;refresh()
      choose(group,id)
      status((remove?'Повернуто оригінали':'Збережено для VPK')+' · '+ids.length)
    }catch{status('Не вдалося зберегти дубль у браузері.')}
    finally{locked=false;buttons()}
  }
  $('saveVoice').onclick=()=>commit(false)
  $('removeVoice').onclick=()=>commit(true)
  return {count,marked,status,hasRu,unsaved:()=>dirty,
    open(h,sfx=false){
      hero=h;soundMode=sfx
      rows=groups[(sfx?'sfx:':'')+h.key]
      $('soundHeading').textContent=sfx?'Звуки здібностей і дій':'Основні репліки'
      $('soundSearch').hidden=!sfx
      $('soundSearch').value=''
      $('voiceStudio').hidden=false
      choose(rows.find(g=>g.ruCount>0)||rows[0])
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
