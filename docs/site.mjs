// Сторінка проєкту для GitHub Pages трьома мовами: node docs/site.mjs
import fs from 'node:fs'
const site='https://masuo2.github.io/DotaCraft/',repo='https://github.com/masuo2/DotaCraft',download=repo+'/releases/latest'
const pages={
  uk:{path:'',name:'Українська',guide:repo+'/blob/main/docs/guide.md',
    title:'DotaCraft: редактор модів і скінів Dota 2 для Windows',
    about:'Безкоштовний редактор модів Dota 2 для Windows. Постав свою 3D-модель замість героя, зміни іконки, портрети, озвучку й звуки та збери готовий VPK.',
    h1:'Зроби свій скін для Dota 2',
    lead:'DotaCraft — безкоштовний редактор модів для Windows. Заміни героя своєю моделлю, перефарбуй іконки, запиши власну озвучку та збери все в один файл VPK.',
    get:'Завантажити DotaCraft',code:'Код на GitHub',help:'Посібник',
    unpack:'Спочатку розпакуй увесь архів. Прямо із ZIP редактор не запуститься.',
    hero:'Аніме-персонаж зі списом Хускара рухається як герой Dota 2',clips:'Рух героя',idle:'Стоїть',run:'Біжить',attack:'Атакує',
    caption:'Цей скін для Хускара вже є в редакторі.',
    rows:[
      ['huskar','Своя модель замість героя','Додай аніме-модель .vrm або файл із Mixamo, і вона сама стане на кістки героя, схожого на людину. Далі вона бігає, б\'ється й чаклує з його анімаціями. Звичайний .glb можна поставити вручну.','3D-майстерня з аніме-моделлю на місці Хускара'],
      ['icons','Іконки предметів і здібностей','Зміни колір, додай ефекти, домалюй по пікселях або постав своє зображення PNG. Одразу видно, як було і як стало.','Редактор іконки Divine Rapier до та після перефарбування'],
      ['kills','Власні First Blood і Rampage','Запиши голос із мікрофона або вибери аудіофайл. Так само замінюються репліки коментатора, героїв і звуки здібностей.','Запис власної репліки для First Blood']],
    moreTitle:'Що ще можна змінити',
    more:[['Портрети героїв','Три зображення для кожного героя.'],['Головне меню','Своє фото, GIF або відео на фоні.'],['Готові моди','Відкрий чужий VPK, подивись, що всередині, і зміни.'],['Курсори','Своє зображення й точка кліку, окремим архівом.'],['Проєкти','Кілька наборів правок і збереження у файл.'],['Мова','Українська, англійська й російська.']],
    stepsTitle:'Як запустити',
    steps:[['Завантаж ZIP','Він лежить на сторінці останнього релізу, у розділі Assets.'],['Розпакуй увесь архів','Права кнопка миші на ZIP, потім «Видобути все».'],['Запусти DotaCraft.cmd','Відкрий розпаковану папку й запусти файл у ній. Першого разу він сам завантажить потрібні програми, до 200 МБ.'],['Збери мод','Для VPK увімкни у Steam безкоштовне доповнення Dota 2 Workshop Tools DLC. Готовий файл додай через Dota 2 Mod Manager.']],
    faqTitle:'Питання',
    faq:[['Скільки це коштує?','Нічого. DotaCraft безкоштовний, а його код відкритий за ліцензією MIT.'],['Чи побачать мій скін інші гравці?','Ні. Мод змінює гру лише на твоєму комп\'ютері.'],['Чи можуть за це заблокувати?','Моди змінюють файли клієнта гри, і Valve не дає щодо них гарантій. Використовуй їх на власний ризик.'],['Що потрібно для роботи?','Windows 10 або 11 і Dota 2 у Steam. Редактор працює у браузері, але всі файли лишаються на твоєму комп\'ютері.'],['Мод перестав працювати після оновлення гри. Що робити?','Відкрий свій проєкт у DotaCraft і збери VPK ще раз.']],
    foot:'DotaCraft — неофіційний проєкт, не пов\'язаний із Valve. Dota 2 є торговою маркою Valve Corporation.',credit:'Аніме-модель: AvatarSample_D, VRoid Project, CC0.',lang:'Мова сторінки'},
  en:{path:'en/',name:'English',guide:repo+'/blob/main/README.en.md',
    title:'DotaCraft: Dota 2 mod editor and skin maker for Windows',
    about:'Free Dota 2 mod editor for Windows. Put your own 3D model in place of a hero, change icons, portraits, voice lines and sounds, and build a ready VPK.',
    h1:'Make your own Dota 2 skin',
    lead:'DotaCraft is a free mod editor for Windows. Replace a hero with your own model, recolour icons, record your own voice lines and build it all into one VPK file.',
    get:'Download DotaCraft',code:'Code on GitHub',help:'Instructions',
    unpack:'Unpack the whole archive first. The editor will not start from inside the ZIP.',
    hero:'An anime character with Huskar\'s spear moving like a Dota 2 hero',clips:'Hero motion',idle:'Stand',run:'Run',attack:'Attack',
    caption:'This Huskar skin comes with the editor.',
    rows:[
      ['huskar','Your model instead of a hero','Add an anime .vrm model or a Mixamo file and it snaps to the bones of any human-shaped hero. It then runs, fights and casts with the hero\'s own animations. You can place an ordinary .glb by hand.','3D workshop with an anime model in place of Huskar'],
      ['icons','Item and ability icons','Change the colour, add effects, draw pixel by pixel or use your own PNG. You see before and after side by side.','Divine Rapier icon editor before and after recolouring'],
      ['kills','Your own First Blood and Rampage','Record with a microphone or pick an audio file. Announcer lines, hero voices and ability sounds are replaced the same way.','Recording a custom First Blood line']],
    moreTitle:'What else you can change',
    more:[['Hero portraits','Three pictures for each hero.'],['Main menu','Your photo, GIF or video in the background.'],['Finished mods','Open someone\'s VPK, see what is inside and change it.'],['Cursors','Your image and click point, as a separate archive.'],['Projects','Several sets of edits, saved to a file.'],['Language','English, Ukrainian and Russian.']],
    stepsTitle:'How to start',
    steps:[['Download the ZIP','It is on the latest release page, under Assets.'],['Unpack the whole archive','Right-click the ZIP, then choose “Extract All”.'],['Run DotaCraft.cmd','Open the unpacked folder and run the file there. The first time, it downloads the tools it needs, up to 200 MB.'],['Build the mod','To build a VPK, turn on the free Dota 2 Workshop Tools DLC in Steam. Add the finished file with Dota 2 Mod Manager.']],
    faqTitle:'Questions',
    faq:[['How much does it cost?','Nothing. DotaCraft is free and its code is open under the MIT licence.'],['Will other players see my skin?','No. A mod changes the game only on your computer.'],['Can I get banned for this?','Mods change game client files, and Valve gives no guarantees about them. Use them at your own risk.'],['What do I need?','Windows 10 or 11 and Dota 2 on Steam. The editor runs in your browser, but all files stay on your computer.'],['My mod stopped working after a game update. What now?','Open your project in DotaCraft and build the VPK again.']],
    foot:'DotaCraft is an unofficial project and is not affiliated with Valve. Dota 2 is a trademark of Valve Corporation.',credit:'Anime model: AvatarSample_D, VRoid Project, CC0.',lang:'Page language'},
  ru:{path:'ru/',name:'Русский',guide:repo+'/blob/main/docs/guide.md',
    title:'DotaCraft: редактор модов и скинов Dota 2 для Windows',
    about:'Бесплатный редактор модов Dota 2 для Windows. Поставь свою 3D-модель вместо героя, измени иконки, портреты, озвучку и звуки и собери готовый VPK.',
    h1:'Сделай свой скин для Dota 2',
    lead:'DotaCraft — бесплатный редактор модов для Windows. Замени героя своей моделью, перекрась иконки, запиши свою озвучку и собери всё в один файл VPK.',
    get:'Скачать DotaCraft',code:'Код на GitHub',help:'Руководство на украинском',
    unpack:'Сначала распакуй весь архив. Прямо из ZIP редактор не запустится.',
    hero:'Аниме-персонаж с копьём Хускара двигается как герой Dota 2',clips:'Движение героя',idle:'Стоит',run:'Бежит',attack:'Атакует',
    caption:'Этот скин для Хускара уже есть в редакторе.',
    rows:[
      ['huskar','Своя модель вместо героя','Добавь аниме-модель .vrm или файл из Mixamo, и она сама встанет на кости героя, похожего на человека. Дальше она бегает, дерётся и колдует с его анимациями. Обычный .glb можно поставить вручную.','3D-мастерская с аниме-моделью на месте Хускара'],
      ['icons','Иконки предметов и способностей','Измени цвет, добавь эффекты, дорисуй по пикселям или поставь своё изображение PNG. Сразу видно, как было и как стало.','Редактор иконки Divine Rapier до и после перекраски'],
      ['kills','Свои First Blood и Rampage','Запиши голос с микрофона или выбери аудиофайл. Так же заменяются реплики комментатора, героев и звуки способностей.','Запись своей реплики для First Blood']],
    moreTitle:'Что ещё можно изменить',
    more:[['Портреты героев','Три изображения для каждого героя.'],['Главное меню','Своё фото, GIF или видео на фоне.'],['Готовые моды','Открой чужой VPK, посмотри, что внутри, и измени.'],['Курсоры','Своё изображение и точка клика, отдельным архивом.'],['Проекты','Несколько наборов правок и сохранение в файл.'],['Язык','Русский, украинский и английский.']],
    stepsTitle:'Как запустить',
    steps:[['Скачай ZIP','Он лежит на странице последнего релиза, в разделе Assets.'],['Распакуй весь архив','Правая кнопка мыши на ZIP, затем «Извлечь все».'],['Запусти DotaCraft.cmd','Открой распакованную папку и запусти файл в ней. В первый раз он сам скачает нужные программы, до 200 МБ.'],['Собери мод','Для VPK включи в Steam бесплатное дополнение Dota 2 Workshop Tools DLC. Готовый файл добавь через Dota 2 Mod Manager.']],
    faqTitle:'Вопросы',
    faq:[['Сколько это стоит?','Нисколько. DotaCraft бесплатный, а его код открыт по лицензии MIT.'],['Увидят ли мой скин другие игроки?','Нет. Мод меняет игру только на твоём компьютере.'],['Могут ли за это заблокировать?','Моды меняют файлы клиента игры, и Valve не даёт по ним гарантий. Используй их на свой риск.'],['Что нужно для работы?','Windows 10 или 11 и Dota 2 в Steam. Редактор работает в браузере, но все файлы остаются на твоём компьютере.'],['Мод перестал работать после обновления игры. Что делать?','Открой свой проект в DotaCraft и собери VPK ещё раз.']],
    foot:'DotaCraft — неофициальный проект, не связанный с Valve. Dota 2 является торговой маркой Valve Corporation.',credit:'Аниме-модель: AvatarSample_D, VRoid Project, CC0.',lang:'Язык страницы'}
}
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
const alternates=[...Object.entries(pages).map(([k,p])=>[k,p.path]),['x-default','en/']]
const html=(code,p)=>{
  const up=p.path?'../':'./',data={'@context':'https://schema.org','@type':'SoftwareApplication',name:'DotaCraft',description:p.about,url:site+p.path,image:site+'social.png',operatingSystem:'Windows 10, Windows 11',applicationCategory:'DesignApplication',inLanguage:code,downloadUrl:download,license:repo+'/blob/main/LICENSE',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}}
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
<script type="application/ld+json">${JSON.stringify(data).replace(/</g,'\\u003c')}</script>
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
      <picture><source media="(prefers-reduced-motion:reduce)" srcset="${up}img/run-still.webp"><img id="actor" src="${up}img/run.webp" width="{W}" height="{H}" alt="${esc(p.hero)}" fetchpriority="high"></picture>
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
const actor=document.getElementById('actor'),still=matchMedia('(prefers-reduced-motion:reduce)').matches?'-still':''
for(const button of document.querySelectorAll('[data-clip]'))button.onclick=()=>{
  const src='${up}img/'+button.dataset.clip+still+'.webp'
  actor.previousElementSibling?.remove();actor.src=src
  for(const b of document.querySelectorAll('[data-clip]'))b.setAttribute('aria-pressed',b===button)
}
</script>
</body>
</html>
`}
// Розмір беремо з готового зображення WebP (заголовок VP8X).
const b=fs.readFileSync(new URL('img/run.webp',import.meta.url)),W=b.readUIntLE(24,3)+1,H=b.readUIntLE(27,3)+1
for(const [code,p] of Object.entries(pages)){
  fs.mkdirSync(new URL('./'+p.path,import.meta.url),{recursive:true})
  fs.writeFileSync(new URL('./'+p.path+'index.html',import.meta.url),html(code,p).replace('{W}',W).replace('{H}',H))
}
fs.writeFileSync(new URL('sitemap.xml',import.meta.url),`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${Object.values(pages).map(p=>`<url><loc>${site+p.path}</loc>${alternates.map(([k,path])=>`<xhtml:link rel="alternate" hreflang="${k}" href="${site+path}"/>`).join('')}</url>`).join('\n')}
</urlset>
`)
