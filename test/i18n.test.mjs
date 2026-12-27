// Повнота перекладів. Не потребує Dota 2.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {messages,t,fromServer} from '../i18n.mjs'
import {kinds} from '../projects.mjs'

const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8')
const cyrillic=/[а-яіїєґ]/i
const client=['editor.mjs','recording.mjs','projects.mjs','viewer.mjs','workshop.mjs','skin.mjs','fit.mjs','sway.mjs','effects.mjs','map.mjs','bones.mjs']
const server=['server.mjs','catalog.mjs','character.mjs','announcer.mjs','importer.mjs','models.mjs','forge.mjs','vpk.mjs','movie.mjs','menu.mjs','cursors.mjs','backgrounds.mjs','voices.mjs','particles.mjs','library.mjs','install.mjs','update.mjs','world.mjs']
const code=f=>read(f).split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n')
const literals=text=>[...text.matchAll(/(\bt\()?'([^'\n]*)'/g)].filter(m=>cyrillic.test(m[2]))
// Значення, які зберігаються в проєкті українською і перекладаються під час показу.
const kindNames=kinds.map(([name])=>name)
const stored=['прев’ю','кадр з відео','Власне фото','Шар ','Шар 1',' МіБ']
const used=new Set([...stored.slice(0,3),...kindNames,'{n} МіБ','Шар {n}','Невірний PNG {id}','Оригінал цієї речі не можна залишити, тож сховай його: {name}'])

test('усі тексти редактора проходять через переклад',()=>{
  for(const f of client)for(const [,wrapped,text] of literals(code(f))){
    assert.ok(wrapped||stored.includes(text)||kindNames.includes(text),f+': без t() — '+text)
    if(wrapped)used.add(text)
  }
  const html=(read('index.html')+read('bones.html')).replace(/<style>[\s\S]*?<\/style>/g,'').replace(/<select id="language"[\s\S]*?<\/select>/,s=>s.split('>')[0]+'>')
  for(const [,text] of html.matchAll(/>([^<]+)</g))if(cyrillic.test(text))used.add(text.trim())
  for(const [,text] of html.matchAll(/(?:title|aria-label|placeholder|alt)="([^"]+)"/g))if(cyrillic.test(text))used.add(text)
  for(const f of server)for(const [,,text] of literals(code(f)))if(!text.endsWith(' ')||!used.has(text+'{id}')&&!used.has(text+'{name}'))used.add(text)
  assert.deepEqual([...used].filter(s=>!Object.hasOwn(messages,s)),[],'немає перекладу')
  assert.deepEqual(Object.keys(messages).filter(s=>!used.has(s)),[],'зайві рядки')
})

test('переклади заповнені й зберігають підстановки',()=>{
  const slots=s=>[...s.matchAll(/\{\w+\}/g)].map(String).sort()
  for(const [uk,row] of Object.entries(messages)){
    assert.equal(row.length,2,uk)
    for(const text of row){
      assert.ok(text.trim(),uk)
      assert.deepEqual(slots(text),slots(uk),uk)
    }
    if(!uk.startsWith('Мова'))assert.doesNotMatch(row[0],cyrillic,uk)
    assert.doesNotMatch(row[1].replace('Мова',''),/[іїєґ]/i,uk)
  }
})

test('вибір мови та значення користувача',()=>{
  assert.equal(t('Створено «{name}».',{name:'$& {n}'}),'Створено «$& {n}».')
  assert.equal(t('Невідомий текст'),'Невідомий текст')
  assert.equal(fromServer('Невірний PNG blink'),'Невірний PNG blink')
  const run=(lang,what=`t('Створено «{name}».',{name:'A'}),fromServer('Невірний PNG blink')`)=>execFileSync(process.execPath,['--input-type=module','-e',
    `import {t,fromServer} from ${JSON.stringify(new URL('../i18n.mjs',import.meta.url).href)};console.log(${what})`],
    {env:{...process.env,DOTACRAFT_LANG:lang},encoding:'utf8',cwd:fileURLToPath(new URL('..',import.meta.url))}).trim()
  assert.equal(run('en'),'Created “A”. Invalid PNG blink')
  assert.match(run('en',"fromServer('Оригінал цієї речі не можна залишити, тож сховай його: axe_belt')"),/cannot be kept, so hide it: axe_belt/)
  assert.equal(run('ru'),'Создан «A». Неверный PNG blink')
  assert.equal(run('xx'),'Створено «A». Невірний PNG blink')
})
