// Істоти, яких герой викликає або якими керує: герой → [файл моделі, назва українською, англійською, російською].
const table={
  beastmaster:[['heroes/beastmaster/beastmaster_beast','Кабан','Boar','Кабан'],['heroes/beastmaster/beastmaster_bird','Яструб','Hawk','Ястреб'],['creeps/neutral_creeps/n_creep_thunder_lizard/n_creep_thunder_lizard_aghs','Динозавр','Thunderhide','Динозавр']],
  brewmaster:[['heroes/brewmaster/brewmaster_earthspirit','Дух землі','Earth spirit','Дух земли'],['heroes/brewmaster/brewmaster_windspirit','Дух бурі','Storm spirit','Дух бури'],['heroes/brewmaster/brewmaster_firespirit','Дух вогню','Fire spirit','Дух огня'],['heroes/brewmaster/brewmaster_voidspirit','Дух порожнечі','Void spirit','Дух пустоты']],
  broodmother:[['heroes/broodmother/spiderling','Павучки','Spiderlings','Паучки']],
  clinkz:[['heroes/clinkz/clinkz_archer','Скелети-лучники','Skeleton archers','Скелеты-лучники']],
  elder_titan:[['heroes/elder_titan/ancestral_spirit','Дух предків','Ancestral spirit','Дух предков']],
  enigma:[['heroes/enigma/eidelon','Ейдолони','Eidolons','Эйдолоны']],
  furion:[['heroes/furion/treant','Енти','Treants','Энты']],
  grimstroke:[['heroes/grimstroke/ink_phantom','Чорнильна примара','Ink phantom','Чернильный фантом']],
  invoker:[['heroes/invoker/forge_spirit','Вогняні духи','Forged spirits','Огненные духи']],
  juggernaut:[['heroes/juggernaut/jugg_healing_ward','Цілющий тотем','Healing ward','Лечащий тотем']],
  lone_druid:[['heroes/lone_druid/spirit_bear','Ведмідь','Spirit bear','Медведь']],
  lycan:[['heroes/lycan/summon_wolves','Вовки','Wolves','Волки']],
  shadow_shaman:[['heroes/shadowshaman/shadowshaman_totem','Змії','Serpent wards','Змеи']],
  skeleton_king:[['creeps/neutral_creeps/n_creep_troll_skeleton/n_creep_skeleton_melee','Скелети','Skeletons','Скелеты']],
  undying:[['heroes/undying/undying_minion','Зомбі','Zombies','Зомби']],
  venomancer:[['heroes/venomancer/venomancer_ward','Отруйні змії','Plague wards','Ядовитые змеи']],
  visage:[['heroes/visage/visage_familiar','Горгульї','Familiars','Горгульи']],
  warlock:[['heroes/warlock/warlock_demon','Голем','Golem','Голем']],
  weaver:[['heroes/weaver/weaver_bug','Жуки','Swarm beetles','Жуки']]
}
export const creatures=Object.fromEntries(Object.entries(table).map(([hero,list])=>[hero,list.map(([file,uk,en,ru])=>({id:hero+'-'+file.split('/').pop(),file:'models/'+file+'.vmdl_c',names:{uk,en,ru}}))]))
const all=Object.values(creatures).flat()
export const creature=id=>all.find(c=>c.id===id)
