// Сторінка проєкту для GitHub Pages трьома мовами: node docs/site.mjs
import fs from 'node:fs'
const site='https://masuo2.github.io/DotaCraft/',repo='https://github.com/masuo2/DotaCraft',download=repo+'/releases/latest'
const pages={
  uk:{path:'',name:'Українська',guide:repo+'/blob/main/docs/guide.md',
    title:'DotaCraft (Дота Крафт): редактор модів і скінів Dota 2',
    about:'Дота Крафт — безкоштовний редактор модів Dota 2 для Windows. Постав свою 3D-модель замість героя, зміни іконки, портрети, озвучку й звуки та збери готовий VPK.',
    h1:'Зроби свій скін для Dota 2',
    lead:'Постав замість героя свою модель, перефарбуй іконки, запиши свою озвучку. DotaCraft збере все в один VPK. Він безкоштовний і працює на Windows.',
    get:'Завантажити DotaCraft',code:'Код на GitHub',help:'Посібник',
    unpack:'Не забудь розпакувати архів: прямо із ZIP не запуститься.',
    hero:'Аніме-дівчина рухається як герой Dota 2',cast:'Персонаж',clips:'Рух героя',idle:'Стоїть',run:'Біжить',attack:'Атакує',
    caption:'Ці скіни вже є в DotaCraft: герой → «3D-модель» → «Бібліотека скінів».',
    rows:[
      ['huskar','Своя модель замість героя','Кинь у редактор модель .vrm або .glb з кістками Mixamo чи Garry\'s Mod, і вона сама стане на кістки героя. Бігатиме, битиметься й чаклуватиме з його анімаціями. Немає кісток? Зроби їх тут же або постав модель вручну.','3D-майстерня з аніме-моделлю на місці Хускара'],
      ['icons','Іконки предметів і здібностей','Перефарбуй, домалюй по пікселях, накинь ефект або просто постав свій PNG. Поруч видно, як було і як стало.','Редактор іконки Divine Rapier до та після перефарбування'],
      ['kills','Власні First Blood і Rampage','Крикни в мікрофон або візьми готовий файл. Так само можна переозвучити коментатора, героїв і їхні здібності.','Запис власної репліки для First Blood']],
    moreTitle:'А ще',
    more:[['Портрети героїв','Усі три, які є в грі.'],['Головне меню','На фон можна поставити фото, гіфку чи відео.'],['Готові моди','Відкрий чужий VPK, глянь, що всередині, і зміни під себе.'],['Істоти героїв','Павучки Бруди, форджі Інвокера, ведмідь Друїда.'],['Карта','Своя картинка на річці, свої вежі, база й дерева, інша пора року.'],['Кур\'єр, кріпи, Рошан','Постав замість них будь-яку модель. Варди теж.'],['Ефекти','Усі заклинання героя в одному кольорі.'],['Курсори','Намалюй свій, збережеться окремим архівом.'],['Проєкти','Роби кілька модів одразу й зберігай їх у файл.'],['Мова','Українська, англійська й російська.']],
    stepsTitle:'Як запустити',
    steps:[['Завантаж ZIP','На сторінці релізу він унизу, у розділі Assets.'],['Розпакуй увесь архів','Права кнопка миші на ZIP, потім «Видобути все».'],['Запусти DotaCraft.cmd','Він лежить у розпакованій папці. Першого разу докачає, чого бракує, до 200 МБ.'],['Збери мод','Щоб зібрати VPK, увімкни у Steam безкоштовне Dota 2 Workshop Tools DLC. Потім натисни «Поставити в Доту».']],
    faqTitle:'Питання',
    faq:[['DotaCraft чи Дота Крафт?','Це одне й те саме. Програма зветься DotaCraft, а українською її пишуть як завгодно: Дота Крафт, ДотаКрафт, Дотакрафт або Крафт Дота. Англійською трапляється Dota Craft і Dota 2 Craft. Скачувати її варто тільки звідси або з GitHub.'],['Скільки це коштує?','Ніскільки. Код теж відкритий, під MIT.'],['Чи побачать мій скін інші гравці?','Ні, його бачиш тільки ти.'],['Чи можуть за це заблокувати?','Моди міняють файли клієнта гри, і Valve нічого щодо них не обіцяє. Користуйся на свій ризик.'],['Що потрібно для роботи?','Windows 10 або 11 і Dota 2 у Steam. Редактор відкривається в браузері, але твої файли нікуди з комп\'ютера не йдуть.'],['Мод перестав працювати після оновлення гри. Що робити?','Відкрий проєкт у DotaCraft і збери VPK ще раз. Зазвичай цього досить.']],
    foot:'DotaCraft неофіційний і з Valve не пов\'язаний. Dota 2 є торговою маркою Valve Corporation.',credit:'Аніме-моделі: VRoid Project, CC0. Armoured Maiden: warpstar і 8sianDude, CC BY 4.0.',lang:'Мова сторінки'},
  en:{path:'en/',name:'English',guide:repo+'/blob/main/README.en.md',
    title:'DotaCraft (Dota Craft): Dota 2 mod editor and skin maker',
    about:'Dota Craft is a free Dota 2 mod editor for Windows. Put your own 3D model in place of a hero, change icons, portraits, voice lines and sounds, and build a ready VPK.',
    h1:'Make your own Dota 2 skin',
    lead:'Put your own model in place of a hero, recolour the icons, record your own voice lines. DotaCraft packs it all into one VPK. It is free and runs on Windows.',
    get:'Download DotaCraft',code:'Code on GitHub',help:'Instructions',
    unpack:'Don\'t forget to unpack the archive: it won\'t start from inside the ZIP.',
    hero:'An anime girl moving like a Dota 2 hero',cast:'Character',clips:'Hero motion',idle:'Stand',run:'Run',attack:'Attack',
    caption:'These skins come with DotaCraft: hero → “3D model” → “Skin library”.',
    rows:[
      ['huskar','Your model instead of a hero','Drop in a .vrm, or a .glb with Mixamo or Garry\'s Mod bones, and it snaps to the hero\'s skeleton. It runs, fights and casts with the hero\'s animations. No bones? Make them right here or place the model by hand.','3D workshop with an anime model in place of Huskar'],
      ['icons','Item and ability icons','Recolour, draw pixel by pixel, add an effect or just use your own PNG. Before and after sit side by side.','Divine Rapier icon editor before and after recolouring'],
      ['kills','Your own First Blood and Rampage','Shout into the microphone or pick a file. You can re-voice the announcer, the heroes and their abilities the same way.','Recording a custom First Blood line']],
    moreTitle:'And also',
    more:[['Hero portraits','All three that the game uses.'],['Main menu','Set a photo, GIF or video as the background.'],['Finished mods','Open someone\'s VPK, look inside and change it to your taste.'],['Hero creatures','Broodmother\'s spiders, Invoker\'s forge spirits, Lone Druid\'s bear.'],['Map','Your own picture on the river, your own towers, Ancient and trees, another season.'],['Courier, creeps, Roshan','Put any model in their place. Wards too.'],['Effects','All of a hero\'s spells in one colour.'],['Cursors','Draw your own, saved as a separate archive.'],['Projects','Work on several mods and save them to files.'],['Language','English, Ukrainian and Russian.']],
    stepsTitle:'How to start',
    steps:[['Download the ZIP','It is at the bottom of the release page, under Assets.'],['Unpack the whole archive','Right-click the ZIP, then choose “Extract All”.'],['Run DotaCraft.cmd','It is in the unpacked folder. The first time, it downloads whatever is missing, up to 200 MB.'],['Build the mod','To build a VPK, turn on the free Dota 2 Workshop Tools DLC in Steam. Then press “Put into Dota”.']],
    faqTitle:'Questions',
    faq:[['Is it DotaCraft or Dota Craft?','Same thing. The program is called DotaCraft, but people also look for it as Dota Craft, Dota 2 Craft, Craft Dota or Дота Крафт. Download it only from here or from GitHub.'],['How much does it cost?','Nothing. The code is open too, under MIT.'],['Will other players see my skin?','No, only you see it.'],['Can I get banned for this?','Mods change game client files, and Valve promises nothing about them. Use them at your own risk.'],['What do I need?','Windows 10 or 11 and Dota 2 on Steam. The editor opens in your browser, but your files never leave your computer.'],['My mod stopped working after a game update. What now?','Open the project in DotaCraft and build the VPK again. That is usually enough.']],
    foot:'DotaCraft is unofficial and not affiliated with Valve. Dota 2 is a trademark of Valve Corporation.',credit:'Anime models: VRoid Project, CC0. Armoured Maiden: warpstar and 8sianDude, CC BY 4.0.',lang:'Page language'},
  ru:{path:'ru/',name:'Русский',guide:repo+'/blob/main/docs/guide.md',
    title:'DotaCraft (Дота Крафт): редактор модов и скинов Dota 2',
    about:'Дота Крафт — бесплатный редактор модов Dota 2 для Windows. Поставь свою 3D-модель вместо героя, измени иконки, портреты, озвучку и звуки и собери готовый VPK.',
    h1:'Сделай свой скин для Dota 2',
    lead:'Поставь вместо героя свою модель, перекрась иконки, запиши свою озвучку. DotaCraft соберёт всё в один VPK. Он бесплатный и работает на Windows.',
    get:'Скачать DotaCraft',code:'Код на GitHub',help:'Руководство на украинском',
    unpack:'Не забудь распаковать архив: прямо из ZIP не запустится.',
    hero:'Аниме-девушка двигается как герой Dota 2',cast:'Персонаж',clips:'Движение героя',idle:'Стоит',run:'Бежит',attack:'Атакует',
    caption:'Эти скины уже есть в DotaCraft: герой → «3D-модель» → «Библиотека скинов».',
    rows:[
      ['huskar','Своя модель вместо героя','Кинь в редактор модель .vrm или .glb с костями Mixamo или Garry\'s Mod, и она сама встанет на кости героя. Будет бегать, драться и колдовать с его анимациями. Нет костей? Сделай их тут же или поставь модель вручную.','3D-мастерская с аниме-моделью на месте Хускара'],
      ['icons','Иконки предметов и способностей','Перекрась, дорисуй по пикселям, накинь эффект или просто поставь свой PNG. Рядом видно, как было и как стало.','Редактор иконки Divine Rapier до и после перекраски'],
      ['kills','Свои First Blood и Rampage','Крикни в микрофон или возьми готовый файл. Так же можно переозвучить комментатора, героев и их способности.','Запись своей реплики для First Blood']],
    moreTitle:'А ещё',
    more:[['Портреты героев','Все три, которые есть в игре.'],['Главное меню','На фон можно поставить фото, гифку или видео.'],['Готовые моды','Открой чужой VPK, глянь, что внутри, и измени под себя.'],['Существа героев','Паучки Бруды, форджи Инвокера, медведь Друида.'],['Карта','Своя картинка на реке, свои башни, база и деревья, другое время года.'],['Курьер, крипы, Рошан','Поставь вместо них любую модель. Варды тоже.'],['Эффекты','Все заклинания героя в одном цвете.'],['Курсоры','Нарисуй свой, сохранится отдельным архивом.'],['Проекты','Делай несколько модов сразу и сохраняй их в файл.'],['Язык','Русский, украинский и английский.']],
    stepsTitle:'Как запустить',
    steps:[['Скачай ZIP','На странице релиза он внизу, в разделе Assets.'],['Распакуй весь архив','Правая кнопка мыши на ZIP, затем «Извлечь все».'],['Запусти DotaCraft.cmd','Он лежит в распакованной папке. В первый раз докачает, чего не хватает, до 200 МБ.'],['Собери мод','Чтобы собрать VPK, включи в Steam бесплатное Dota 2 Workshop Tools DLC. Потом нажми «Поставить в Доту».']],
    faqTitle:'Вопросы',
    faq:[['DotaCraft или Дота Крафт?','Это одно и то же. Программа называется DotaCraft, а по-русски её пишут как угодно: Дота Крафт, ДотаКрафт, Дотакрафт или Крафт Дота. На английском встречается Dota Craft и Dota 2 Craft. Скачивать её стоит только отсюда или с GitHub.'],['Сколько это стоит?','Нисколько. Код тоже открыт, под MIT.'],['Увидят ли мой скин другие игроки?','Нет, его видишь только ты.'],['Могут ли за это заблокировать?','Моды меняют файлы клиента игры, и Valve ничего насчёт них не обещает. Пользуйся на свой риск.'],['Что нужно для работы?','Windows 10 или 11 и Dota 2 в Steam. Редактор открывается в браузере, но твои файлы никуда с компьютера не уходят.'],['Мод перестал работать после обновления игры. Что делать?','Открой проект в DotaCraft и собери VPK ещё раз. Обычно этого хватает.']],
    foot:'DotaCraft неофициальный и с Valve не связан. Dota 2 является торговой маркой Valve Corporation.',credit:'Аниме-модели: VRoid Project, CC0. Armoured Maiden: warpstar и 8sianDude, CC BY 4.0.',lang:'Язык страницы'}
}
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
const alternates=[...Object.entries(pages).map(([k,p])=>[k,p.path]),['x-default','en/']]
const names=['Dota Craft','Дота Крафт','ДотаКрафт','Дотакрафт','Крафт Дота','Craft Dota','Dota 2 Craft']
const girls=[['maiden','Armoured Maiden'],['darkness','Darkness'],['mint','AvatarSample E'],['azure','AvatarSample F'],['rose','AvatarSample G']]
const html=(code,p)=>{
  const up=p.path?'../':'./',data={'@context':'https://schema.org','@type':'SoftwareApplication',name:'DotaCraft',alternateName:names,description:p.about,url:site+p.path,image:site+'social.png',operatingSystem:'Windows 10, Windows 11',applicationCategory:'DesignApplication',inLanguage:code,downloadUrl:download,license:repo+'/blob/main/LICENSE',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}}
  return `<!doctype html>
<html lang="${code}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.about)}">
<link rel="canonical" href="${site+p.path}">
${alternates.map(([k,path])=>`<link rel="alternate" hreflang="${k}" href="${site+path}">`).join('\n')}
<meta property="og:type" content="website">
<meta property="og:site_name" content="DotaCraft">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.about)}">
<meta property="og:url" content="${site+p.path}">
<meta property="og:image" content="${site}social.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#71edc3">
<link rel="icon" href="${up}logo.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400;600&family=Unbounded:wght@500;700&display=swap">
<link rel="stylesheet" href="${up}site.css">
${p.path?'':`<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'WebSite',name:'DotaCraft',alternateName:names,url:site})}</script>\n`}<script type="application/ld+json">${JSON.stringify(data).replace(/</g,'\\u003c')}</script>
</head>
<body>
<div class="field">
  <header class="wrap top">
    <a class="brand" href="./"><img src="${up}logo.svg" width="36" height="36" alt="">DotaCraft</a>
    <nav aria-label="${esc(p.lang)}">${Object.entries(pages).map(([k,x])=>`<a href="${up+x.path}" lang="${k}" hreflang="${k}"${k===code?' aria-current="page"':''}>${x.name}</a>`).join('')}</nav>
  </header>
  <main class="wrap hero">
    <div class="pitch">
      <h1>${esc(p.h1)}</h1>
      <p class="lead">${esc(p.lead)}</p>
      <p class="actions"><a class="get" href="${download}">${esc(p.get)}</a><a href="${repo}">${esc(p.code)}</a></p>
      <p class="unpack">${esc(p.unpack)}</p>
    </div>
    <figure class="actor">
      <div class="stage"><video id="actor" class="on" poster="${up}img/girls/maiden.webp" width="960" height="680" muted loop playsinline aria-label="${esc(p.hero)}"></video><video id="next" width="960" height="680" muted loop playsinline preload="auto" aria-hidden="true"></video></div>
      <div class="cast" role="group" aria-label="${esc(p.cast)}">${girls.map(([id,name])=>`<button type="button" data-girl="${id}" aria-pressed="${id==='maiden'}" title="${name}"><img src="${up}img/girls/${id}-face.webp" width="56" height="56" alt="${name}"></button>`).join('')}</div>
      <div class="clips" role="group" aria-label="${esc(p.clips)}">${['idle','run','attack'].map(c=>`<button type="button" data-clip="${c}" aria-pressed="${c==='run'}">${esc(p[c])}</button>`).join('')}</div>
      <figcaption>${esc(p.caption)}</figcaption>
    </figure>
  </main>
</div>
<section class="wrap rows">
${p.rows.map(([img,title,text,alt])=>`  <article>
    <div><h2>${esc(title)}</h2><p>${esc(text)}</p></div>
    <img src="${up}img/${img}-${code}.webp" width="1200" height="729" loading="lazy" alt="${esc(alt)}">
  </article>`).join('\n')}
</section>
<section class="wrap more">
  <h2>${esc(p.moreTitle)}</h2>
  <dl>${p.more.map(([a,b])=>`<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
</section>
<section class="start">
  <div class="wrap">
    <h2>${esc(p.stepsTitle)}</h2>
    <ol>${p.steps.map(([a,b])=>`<li><h3>${esc(a)}</h3><p>${esc(b)}</p></li>`).join('')}</ol>
    <p class="actions"><a class="get" href="${download}">${esc(p.get)}</a><a href="${p.guide}">${esc(p.help)}</a></p>
  </div>
</section>
<section class="wrap faq">
  <h2>${esc(p.faqTitle)}</h2>
  <div>${p.faq.map(([a,b])=>`<details><summary>${esc(a)}</summary><p>${esc(b)}</p></details>`).join('')}</div>
</section>
<footer class="wrap"><p>${esc(p.foot)}</p><p>${esc(p.credit)}</p></footer>
<script>
// Нове відео вантажиться під старим і змінює його, коли вже готове, тому картинка не завмирає.
let on=document.getElementById('actor'),off=document.getElementById('next'),girl='maiden',clip='run',turn=0
// Safari не показує прозорий WebM, для нього є mp4 на кольоровому тлі.
const type=/^((?!chrome|android|firefox).)*safari/i.test(navigator.userAgent)?'.mp4':'.webm'
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,at=(g,c)=>'${up}img/girls/'+g+'-'+c+type,kept=new Map()
const keep=url=>{if(!kept.has(url))kept.set(url,fetch(url).then(r=>r.ok?r.blob():Promise.reject()).then(b=>URL.createObjectURL(b)).catch(()=>{kept.delete(url);return url}));return kept.get(url)}
const ahead=()=>{for(const c of ['run','idle','attack'])keep(at(girl,c))}
async function show(){
  const mine=++turn
  for(const b of document.querySelectorAll('[data-clip]'))b.setAttribute('aria-pressed',b.dataset.clip===clip)
  for(const b of document.querySelectorAll('[data-girl]'))b.setAttribute('aria-pressed',b.dataset.girl===girl)
  const src=await keep(at(girl,clip))
  if(mine!==turn)return
  off.oncanplay=async()=>{
    off.oncanplay=null
    if(mine!==turn)return
    if(!calm)await off.play().catch(()=>{})
    if(mine!==turn)return
    off.classList.add('on');on.classList.remove('on');on.pause();[on,off]=[off,on];ahead()
  }
  off.src=src;off.load()
}
for(const b of document.querySelectorAll('[data-clip]'))b.onclick=()=>{clip=b.dataset.clip;show()}
for(const b of document.querySelectorAll('[data-girl]'))b.onclick=()=>{girl=b.dataset.girl;show()}
// Поза екраном відео не грає й не вантажить комп'ютер.
if(!calm)new IntersectionObserver(([e])=>{if(!on.src)return;if(e.isIntersecting)on.play().catch(()=>{});else on.pause()}).observe(on.parentElement)
show()
</script>
</body>
</html>
`}
for(const [code,p] of Object.entries(pages)){
  fs.mkdirSync(new URL('./'+p.path,import.meta.url),{recursive:true})
  fs.writeFileSync(new URL('./'+p.path+'index.html',import.meta.url),html(code,p))
}
fs.writeFileSync(new URL('sitemap.xml',import.meta.url),`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${Object.values(pages).map(p=>`<url><loc>${site+p.path}</loc>${alternates.map(([k,path])=>`<xhtml:link rel="alternate" hreflang="${k}" href="${site+path}"/>`).join('')}</url>`).join('\n')}
</urlset>
`)
