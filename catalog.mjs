// Valve KeyValues. Keep repeated keys in source order.
function parse(text){
  const tokens=text.replace(/\/\/[^\r\n]*/g,'').match(/"(?:\\.|[^"\\])*"|[{}]|[^\s{}"]+/g) || []
  let i=0
  const read=()=>tokens[i++]?.replace(/^"|"$/g,'')
  function block(){
    const entries=[]
    while(i<tokens.length){
      const key=read()
      if(key==='}')break
      const value=read()
      entries.push([key,value==='{'?block():value])
    }
    return entries
  }
  return block()[0]?.[1]
}

export function shopSections(list,text){
  const names={consumables:'Витратні предмети',attributes:'Атрибути',weapons_armor:'Спорядження',misc:'Різне',basics:'Основне',support:'Підтримка',defense:'Захист',weapons:'Зброя',artifacts:'Артефакти',secretshop:'Таємна крамниця'}
  const left=new Set(list),result=[]
  for(const [key,entries] of parse(text)){
    if(!Object.hasOwn(names,key))continue
    const members=entries.filter(([k])=>k==='item').map(([,v])=>v.slice(5)).filter(id=>left.delete(id))
    if(members.length)result.push([names[key],members])
  }
  if(left.size)result.push(['Інші рівні та предмети',[...left]])
  return result
}

export function catalog(icons,itemsText){
  const active=new Set()
  for(const [key,fields] of parse(itemsText)){
    if(!key.startsWith('item_') || key.startsWith('item_recipe_') || !Array.isArray(fields))continue
    const item=Object.fromEntries(fields)
    if(item.IsObsolete==='1')continue
    const neutral=item.ItemIsNeutralActiveDrop==='1'||item.ItemIsNeutralPassiveDrop==='1'
    // Purchasable defaults to true. Zero-cost Observer Wards are valid too.
    if(!neutral && item.ItemPurchasable!=='0' && item.ItemCost!==undefined && !key.includes('_arcana')){
      active.add(key.slice(5))
    }
  }
  if(!active.has('blink'))throw Error('Не вдалося прочитати списки предметів Dota 2')
  return icons.filter(id=>active.has(id))
}

