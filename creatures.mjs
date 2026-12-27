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
// Кур'єр, варди, будівлі й дерева нікому з героїв не належать, тому живуть під назвою «world».
// У веж є ще дві побиті моделі: гра ставить їх, коли здоров'я падає.
// Мегакріпи й кріпи з прапором мають власні файли, тож міняються разом зі звичайними.
const tree=list=>list.map(n=>'models/props_tree/'+n+'.vmdl_c')
table.world=[
  ['props_gameplay/donkey','Кур’єр Світла','Radiant courier','Курьер Света'],['props_gameplay/donkey_wings','Кур’єр Світла з крилами','Radiant courier with wings','Курьер Света с крыльями'],
  ['props_gameplay/donkey_dire','Кур’єр Темряви','Dire courier','Курьер Тьмы'],['props_gameplay/donkey_dire_wings','Кур’єр Темряви з крилами','Dire courier with wings','Курьер Тьмы с крыльями'],
  ['props_gameplay/default_ward','Варди','Wards','Варды'],
  ...[['radiant_tower002','Вежі Світла','Radiant towers','Башни Света'],['dire_tower002','Вежі Темряви','Dire towers','Башни Тьмы']].map(([f,...names])=>['props_structures/'+f,...names,[1,2].map(n=>'models/props_structures/default/'+f+'_dest_lvl'+n+'.vmdl_c')]),
  ['props_structures/radiant_ancient001','Головна база Світла','Radiant Ancient','Главная база Света'],['props_structures/dire_ancient_base001','Головна база Темряви','Dire Ancient','Главная база Тьмы'],
  ['creeps/roshan/roshan','Рошан','Roshan','Рошан'],
  ['props_gameplay/divine_sentinel/divine_sentinel_cube','Торментор','Tormentor','Торментор'],
  ...[['creep_radiant_melee/radiant_melee',['creep_radiant_melee/radiant_flagbearer'],'Кріп Світла, ближній бій','Radiant melee creep','Крип Света, ближний бой'],['creep_radiant_ranged/radiant_ranged',[],'Кріп Світла, дальній бій','Radiant ranged creep','Крип Света, дальний бой'],
    ['creep_bad_melee/creep_bad_melee',['creep_bad_melee/creep_bad_flagbearer'],'Кріп Темряви, ближній бій','Dire melee creep','Крип Тьмы, ближний бой'],['creep_bad_ranged/lane_dire_ranged',[],'Кріп Темряви, дальній бій','Dire ranged creep','Крип Тьмы, дальний бой']]
    .map(([f,flag,...names])=>['creeps/lane_creeps/'+f,...names,[f+'_mega',...flag.flatMap(b=>[b,b+'_mega'])].map(n=>'models/creeps/lane_creeps/'+n+'.vmdl_c')]),
  ['creeps/lane_creeps/creep_good_siege/creep_good_siege','Катапульта Світла','Radiant siege creep','Катапульта Света'],['creeps/lane_creeps/creep_bad_siege/creep_bad_siege','Катапульта Темряви','Dire siege creep','Катапульта Тьмы'],
  ['props_tree/tree_oak_01','Дерева Світла','Radiant trees','Деревья Света',tree(['tree_oak_01b','tree_oak_02',...['snow','autumn','spring'].flatMap(s=>['01','01b','02'].map(n=>'tree_oak_'+s+'_'+n)),'tree_pine_01','tree_pine_02','tree_pine_03b','tree_pine_01_heavysnow','tree_pine_02_heavysnow','tree_pine_snow_03b','tree_bamboo_01','tree_bamboo_02','tree_bamboo_snow_01','tree_bamboo_snow_02'])],
  ['props_tree/dire_tree004','Дерева Темряви','Dire trees','Деревья Тьмы',tree(['dire_tree004b','dire_tree007','dire_tree008','dire_tree004_tint','dire_tree004b_tintable','dire_tree007_tintable','dire_tree008_tintable'])]
]
export const creatures=Object.fromEntries(Object.entries(table).map(([hero,list])=>[hero,list.map(([file,uk,en,ru,also])=>({id:hero+'-'+file.split('/').pop(),file:'models/'+file+'.vmdl_c',names:{uk,en,ru},...also&&{also}}))]))
const all=Object.values(creatures).flat()
export const creature=id=>all.find(c=>c.id===id)
