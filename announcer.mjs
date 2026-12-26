import fs from 'node:fs'
import path from 'node:path'

// Перший збіг перемагає, решта потрапляє до «Інших реплік».
const kills=[
  ['First Blood',/1st_?blood|first_?blood/],['Double Kill',/double|twoforone/],['Triple Kill',/triple/],
  ['Ultra Kill',/ultra/],['Rampage',/rampage/],['Killing Spree',/spree/],['Dominating',/dominat/],
  ['Mega Kill',/mega/],['Unstoppable',/unstop/],['Wicked Sick',/wicked/],['Monster Kill',/monster/],
  ['Godlike',/^(?!.*beyond).*god_?like/],['Beyond Godlike',/holy|beyond/],['Ownage',/ownage|owned|owning/],
  ['Team Wipe',/wipe|full_?team/]
]
const events=[
  ['Рошан',/rosh|aegis|cheese/],
  ['Атака трону',/anc(ient)?_att/],
  ['Атака вежі',/(twr|tower)_?att/],['Вежу знищено',/(twr|tower)_?(fall|dest)/],['Вежу добито своїми',/(twr|tower)_?den/],
  ['Атака бараків',/(rax|barracks?)_?att/],['Бараки знищено',/(rax|barracks?)_?(fall|dest)/],
  ['Мегакріпи',/mega_?(now|creep|followup)/],
  ['Перемога',/victory|(^|_)vict?(_|$)/],['Поразка',/defeat/],
  ['Заборона героїв',/(^|_)ban(s|ned)?(_|$)/],
  ['Вибір героїв',/(^|_)pick|choose|hero_selection|now_select|complete|count_pick|(^|_)comp_|draft|time_(reserve|extra)/],
  ['Режим гри',/(^|_)type_|game_?mode/],
  ['Початок бою',/battle|prepare|welcome|(^|_)start(_|$)|game_start/],
  ['Гліф, скан і аванпости',/fort|glyph|scan|outpost|shrine/],
  ['Кур’єр',/cour/],
  ['Зниклі вороги',/missing|(^|_)mia(_|$)|(^|_)miss_/],
  ['Пауза та з’єднання',/connect|pause|quit/],
  ['Покупки',/purchase/],['Смерть',/player_death/],['Відродження',/respaw/]
]
// Назви, які не можна отримати з імені файла.
const names={
  announcer:'Dota 2',diretide_2012:'Death Prophet',dlc_workshop_pirate:"The Pirate Cap'n",dlc_pflax:'Pyrion Flax',
  dlc_kunkka_tide:'Kunkka & Tidehunter',dlc_naturesprophet:"Nature's Prophet",dlc_stormspirit:'Storm Spirit',
  dlc_glados:'GLaDOS',dlc_defensegrid:'Defense Grid',dlc_stanleyparable:'The Stanley Parable',dlc_kleiner:'Dr. Kleiner',
  dlc_ti10_vog:'Voice of The International',dlc_gaben:'Gabe Newell',dlc_cavej:'Cave Johnson',dlc_fallout4:'Fallout 4',
  dlc_diretide2020:'Diretide',dlc_tusk:'Tuskar',dlc_rick_and_morty:'Rick and Morty',
  event_midway_of_madness_announcer_cogliacci:'Midway of Madness'
}
const title=s=>names[s]||s.replace(/^dlc_/,'').split('_').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ')

export function announcerRows(lines,kind,ru=new Set()){
  const table=kind==='kills'?kills:events,other='Інші репліки'
  const rows=new Map([...table.map(([label])=>label),other].map(label=>[label,[]]))
  for(const id of lines){
    const name=path.posix.basename(id).toLowerCase()
    rows.get(table.find(([,re])=>re.test(name))?.[0]||other).push(id)
  }
  return [...rows].filter(([,list])=>list.length).map(([label,list])=>({
    label,lines:list.sort((a,b)=>Number(ru.has(b))-Number(ru.has(a))),ruCount:list.filter(id=>ru.has(id)).length
  }))
}
// Коментатори та серії вбивств: окремі набори, які гравець вибирає в Dota 2.
export function announcers({cache,voice}){
  const folder=path.join(cache,'soundevents/voscripts'),packs=[]
  for(const file of fs.readdirSync(folder)){
    const id=/^game_sounds_vo_((?:event_\w+_)?announcer\w*)\.vsndevts$/.exec(file)?.[1]
    if(!id||/chat_wheel|dota_fighter/.test(id))continue
    const kind=id.endsWith('_killing_spree')?'kills':'events'
    // Фрази для матчів The International звичайний гравець не чує.
    const lines=[...new Set(Array.from(fs.readFileSync(path.join(folder,file),'utf8')
      .matchAll(/"(sounds\/vo\/[a-z0-9_]+\/[a-z0-9_]+)\.vsnd"/gi),m=>m[1].toLowerCase()))]
      .filter(line=>voice.available.has(line+'.vsnd_c')&&!(id==='announcer'&&/[/_](ti|intl)\d+_/.test(line)))
    if(!lines.length)continue
    const key=kind+':'+id
    voice.groups[key]=announcerRows(lines,kind,voice.ru)
    for(const line of lines)voice.allowed.add(line)
    const base=id.replace(/_killing_spree$/,'')
    packs.push({key,kind,name:title(base==='announcer'?base:base.replace(/^announcer_/,'')),base:base==='announcer'})
  }
  return packs.sort((a,b)=>Number(b.base)-Number(a.base)||a.name.localeCompare(b.name,'en'))
}
