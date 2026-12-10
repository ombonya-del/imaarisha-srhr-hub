#!/usr/bin/env python3
"""
Build the community guide — What is SRHR? / SRHR Ni Nini? / SRHR Ni? —
from the single source guide (the SRHR Orgs field guide).

  source : hub2/public/field-guide/index.html   (Changing the SRHR Conversation — for SRHR orgs)
  output : ukweli/public/talk/                    (served at ukweli.imaarishasrhr.org/talk/)

Run from the repo root after any change to the source guide:
    python3 scripts/build_talk_guide.py

The community build is the source guide locked to community mode: the scenes
and tools without facilitator activities, renamed per language, with Ukweli's
quick-exit button, and the illustrations loaded from the hub (no second copy).
"""
import json, os, re, shutil, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'hub2/public/field-guide')
OUT = os.path.join(ROOT, 'ukweli/public/talk')
HUB_ART = 'https://hub.imaarishasrhr.org/field-guide/art/'
HUB_GUIDE = 'https://hub.imaarishasrhr.org/field-guide/'
NAMES = {'en': 'What is SRHR?', 'sw': 'SRHR Ni Nini?', 'sheng': 'SRHR Ni?'}
SUBS = {'en': 'A self-guide · UkweliSRHR', 'sw': 'Mwongozo binafsi · UkweliSRHR', 'sheng': 'Self-guide · UkweliSRHR'}

s = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        sys.exit(f'build_talk_guide: expected {count}× {old[:70]!r}, found {n}. Has the source guide changed?')
    s = s.replace(old, new)

# Identity and version
rep('window.GUIDE_ID="orgs";window.GUIDE_MODE="fac";', 'window.GUIDE_ID="community";window.GUIDE_MODE="com";')
s = re.sub(r'<title>.*?</title>', '<title>What is SRHR? · SRHR Ni Nini? — UkweliSRHR</title>', s, count=1)
s = re.sub(r'<meta name="description" content="[^"]*">',
           '<meta name="description" content="What is SRHR? SRHR Ni Nini? Eight short, self-paced modules built around one Kenyan family — part of UkweliSRHR.">', s, count=1)
s = re.sub(r'<meta name="apple-mobile-web-app-title" content="[^"]*">', '<meta name="apple-mobile-web-app-title" content="SRHR Ni Nini?">', s, count=1)

# Names (hero eyebrow in all three languages, sidebar / header brand)
rep('<div class="eyebrow">Changing the SRHR Conversation</div>', f'<div class="eyebrow">{NAMES["en"]}</div>')
rep('"Kubadilisha Mazungumzo kuhusu SRHR"', json.dumps(NAMES['sw'], ensure_ascii=False))
rep('"Ku-change Conversation ya SRHR"', json.dumps(NAMES['sheng'], ensure_ascii=False))
rep('<span class="bs1">Changing the SRHR Conversation</span><span class="bs2">A Field Guide</span>',
    f'<span class="bs1">{NAMES["en"]}</span><span class="bs2">{SUBS["en"]}</span>', 2)

# Opening paragraph written for a community reader (all three languages)
LEDE = {'en': 'Eight short modules built around the <b>Achieng family</b> — a family like many in Kenya. Each one opens on a scene you will recognise and ends in a tool you can try. Go at your own pace; your progress saves on your phone, and it works offline.',
        'sw': 'Moduli nane fupi zilizojengwa kuzunguka <b>familia ya Achieng</b> — familia kama nyingi nchini Kenya. Kila moja inaanza na tukio utakalolitambua na kuishia na zana unayoweza kujaribu. Jifunze kwa kasi yako; maendeleo yako huhifadhiwa kwenye simu yako, na hufanya kazi bila mtandao.',
        'sheng': 'Module nane fupi zilizojengwa kuzunguka <b>family ya Achieng</b> — family kama mob Kenya. Kila moja ina-start na scene uta-recognise na ku-end na tool unaweza jaribu. Learn kwa speed yako; progress yako ina-save kwa simu yako, na inawork offline.'}
s = re.sub(r'(<p class="lede">).*?(</p>)', lambda m: m.group(1) + LEDE['en'] + m.group(2), s, count=1, flags=re.S)
def set_row(arr, sel, html):
    global s
    a = s.index('var ' + arr + '=[')
    i = s.index('["' + sel + '", "', a)
    j = i + len('["' + sel + '", ')
    end = j + 1
    while True:                      # end of the JSON string
        if s[end] == '\\': end += 2; continue
        if s[end] == '"': break
        end += 1
    s = s[:j] + json.dumps(html, ensure_ascii=False) + s[end + 1:]
set_row('CHROME_SW', '.hero .lede', LEDE['sw'])
set_row('CHROME_SH', '.hero .lede', LEDE['sheng'])

# ── Community guide = the story only: opening, eight modules, cast, progress ──
# Everything for organisations is removed (not just hidden).
def cut(start_marker, end_marker, inclusive_end=True, required=True):
    global s
    i = s.find(start_marker)
    if i < 0:
        if required: sys.exit(f'build_talk_guide: {start_marker[:60]!r} not found')
        return
    j = s.find(end_marker, i)
    if j < 0: sys.exit(f'build_talk_guide: end of {start_marker[:40]!r} not found')
    s = s[:i] + s[j + (len(end_marker) if inclusive_end else 0):]
cut('<section id="facilitator">', '</section>')                     # facilitator section, documents, training form
cut('<div class="audhint" id="audhint">', '<div class="langtoggle" id="langtoggle"', inclusive_end=False)  # version picker + pointer
cut('<div class="docview" id="docview"', '</script>')               # document reader + its script
s = re.sub(r'<button class="navitem" data-jump="facilitator">.*?</button>\s*', '', s, flags=re.S)
s = re.sub(r'<button data-jump="facilitator">.*?</button>\s*', '', s, flags=re.S)

# Module kickers and titles written for a community reader
TITLES = {
 'en': [('The System','One girl, four forces','Her world','One girl, four forces'),
        ('Disinformation','An environment tilted against health','Myths','Why SRHR myths spread so fast'),
        ('Culture &amp; Patriarchy','A structure, not a bag of bad attitudes','Culture &amp; family','More than bad attitudes'),
        ('Reframing','The audience is not where the sector is','Talking','How to talk so people listen'),
        ('What Works','Proof points your strategy can stand on','What helps','What really makes a difference'),
        ('The Operating System','From a guide to five habits','Everyday habits','Five habits that keep the truth moving'),
        ('Mother &amp; Aunty · Part 1','The strategic frontier','Mothers &amp; aunties · 1','Mothers and aunties: the first teachers'),
        ('Mother &amp; Aunty · Part 2','The facilitator curriculum','Mothers &amp; aunties · 2','From worried aunty to champion')],
 'sw': [('Mfumo','Msichana mmoja, mvuto nne','Ulimwengu wake','Msichana mmoja, nguvu nne'),
        ('Upotoshaji','Mazingira yaliyoegemea dhidi ya afya','Uongo','Kwa nini uongo kuhusu SRHR huenea haraka'),
        ('Utamaduni na Mfumo-dume','Ni muundo, si tu tabia mbaya','Utamaduni na familia','Zaidi ya tabia mbaya'),
        ('Kuweka Upya Mtazamo','Hadhira haiko mahali sekta ilipo','Kuzungumza','Jinsi ya kuongea ili usikilizwe'),
        ('Kinachofanya Kazi','Hoja za ushahidi mkakati wako unaweza kutegemea','Kinachosaidia','Kinacholeta mabadiliko kweli'),
        ('Mfumo wa Uendeshaji','Kutoka mwongozo hadi tabia tano','Tabia za kila siku','Tabia tano zinazoeneza ukweli'),
        ('Mama &amp; Shangazi · Sehemu 1','Mstari wa mbele wa kimkakati','Mama na shangazi · 1','Mama na shangazi: walimu wa kwanza'),
        ('Mama &amp; Shangazi · Sehemu 2','Mtaala wa mwezeshaji','Mama na shangazi · 2','Kutoka shangazi mwenye wasiwasi hadi bingwa')],
 'sheng': [('Mfumo','Dame mmoja, maforce nne','World yake','Dame mmoja, maforce nne'),
        ('Ufake','Mazingira yamebeba upande dhidi ya afya','Ufake','Mbona ufake wa SRHR unaenea haraka'),
        ('Utamaduni na Mfumo-dume','Ni structure, si tu tabia mbaya','Culture na family','Si tu tabia mbaya'),
        ('Kuweka Upya Frame','Audience haiko mahali sekta iko','Kuongea','Vile ya kuongea ndio usikizwe'),
        ('Kinachoshika','Ma-point za evidence strategy yako inaweza tegemea','Kinachosaidia','Kitu inaleta change kweli'),
        ('Operating System','Kutoka mwongozo hadi tabia tano','Habits za kila siku','Habits tano zinasukuma ukweli'),
        ('Mama &amp; Shangazi · Sehemu 1','Front line ya kimkakati','Mama na shangazi · 1','Mama na shangazi: ma-teacher wa kwanza'),
        ('Mama &amp; Shangazi · Sehemu 2','Curriculum ya facilitator','Mama na shangazi · 2','Kutoka shangazi mwenye wasiwasi hadi champion')],
}
for k_old, t_old, k_new, t_new in TITLES['en']:
    rep(f'{{k:"{k_old}",t:"{t_old}"', f'{{k:"{k_new}",t:"{t_new}"')
for arr, lg in (('MODS_SW', 'sw'), ('MODS_SH', 'sheng')):
    a = s.index(arr + '=[')
    for k_old, t_old, k_new, t_new in TITLES[lg]:
        old = '"k": ' + json.dumps(k_old, ensure_ascii=False) + ', "t": ' + json.dumps(t_old, ensure_ascii=False)
        new = '"k": ' + json.dumps(k_new, ensure_ascii=False) + ', "t": ' + json.dumps(t_new, ensure_ascii=False)
        i = s.find(old, a)
        if i < 0: sys.exit(f'build_talk_guide: {lg} title not found: {t_old}')
        s = s[:i] + new + s[i + len(old):]

# The training-form code in the shared tracker script is for the orgs guide only
i = s.find('  // ── Log a training (orgs guide) ──')
if i < 0: sys.exit('build_talk_guide: training-form code not found in tracker')
j = s.find('\n})();\n</script>', i)
s = s[:i] + s[j + 1:]
s = s.replace('.mode-com [data-jump="facilitator"]{display:none}', '')
s = re.sub(r'#trainlog \.facp\{.*?\.tf-msg\.err\{color:var\(--crit\)\}', '', s, count=1, flags=re.S)   # its styles

# Footer: this guide lives inside UkweliSRHR
s = re.sub(r'<p class="resline" id="resline">.*?</p>',
           '<p class="resline" id="resline">Part of <b>UkweliSRHR</b> — ask anonymously, bust myths and find services at <a href="/" class="u">ukweli.imaarishasrhr.org</a>.</p>',
           s, count=1, flags=re.S)

# No QR codes or print notes in the community guide (Module 8's "field cards" note)
import re as _re
_qr = _re.compile(r"^    '<div class=\"note\"><div class=\"qr\">'\+QR\.ma\+.*\+'</div>';$", _re.M)
if len(_qr.findall(s)) != 1:
    sys.exit('build_talk_guide: Module 8 QR note not found')
s = _qr.sub("    '';", s)

# Community-only Modules 5–8 (content + two new tools), see scripts/talk_community_mods.js
MODS_HOOK = 'MODS_SH.forEach(function(m,i){m.render=MODS_EN[i].render;});'
rep(MODS_HOOK, MODS_HOOK + '\n' + open(os.path.join(ROOT, 'scripts/talk_community_mods.js'), encoding='utf-8').read())

# Community cast card: Mama Josephine without programme language
rep('the CHP who bridges the clinic and the doorstep, reinforcing the new scripts where the programme itself cannot reach.', 'the CHP who brings the clinic to your doorstep. You can ask her anything without travelling anywhere.')
rep('CHP anayeunganisha kliniki na mlango, akiimarisha ujumbe mpya mahali ambapo programu yenyewe haiwezi kufika.', 'CHP anayeleta kliniki hadi mlangoni kwako. Unaweza kumuuliza chochote bila kusafiri popote.')
rep('CHP anaye-bridge kliniki na doorstep, aki-reinforce script mpya mahali program haiwezi fika.', 'CHP analeta clinic hadi kwa doorstep yako. Unaweza muuliza chochote bila kuenda mbali.')

# Illustrations come from the hub copy of the guide
n_art = s.count('src="art/')
s = s.replace('src="art/', 'src="' + HUB_ART)

# Back-to-Ukweli link, per-language brand, and Ukweli's quick exit
EXTRA = '''<style>
.uk-back{display:inline-block;font:800 12.5px/1 var(--body);color:var(--green);text-decoration:none;margin:0 0 12px;padding:7px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card)}
.uk-exit{position:fixed;right:62px;top:calc(14px + env(safe-area-inset-top));z-index:70;font:800 11px/1 var(--body);letter-spacing:.04em;color:#C23B2A;background:var(--card);border:1px solid #C23B2A;border-radius:999px;padding:8px 11px;cursor:pointer}
@media (min-width:900px){.uk-exit{right:20px;top:18px}}
.mx .rc .uk-go{display:inline-block;margin-top:8px;font-weight:800;font-size:13px;color:var(--green);text-decoration:none}
</style>
<button class="uk-exit" id="ukexit" type="button" title="Leave this site instantly" aria-label="Leave this site instantly">✕ EXIT</button>
<script>
(function(){
  var NAMES=__NAMES__, SUBS=__SUBS__;
  function brand(lg){lg=NAMES[lg]?lg:'en';document.querySelectorAll('.brandsub .bs1').forEach(function(e){e.textContent=NAMES[lg]});document.querySelectorAll('.brandsub .bs2').forEach(function(e){e.textContent=SUBS[lg]});
    var b=document.getElementById('ukback');if(b)b.textContent=lg==='en'?'← UkweliSRHR':'← Rudi UkweliSRHR';
    var x=document.getElementById('ukexit');if(x)x.textContent=lg==='en'?'✕ EXIT':(lg==='sw'?'✕ TOKA':'✕ TOKA');}
  try{brand(localStorage.getItem('ima_fg_lang')||'en')}catch(e){brand('en')}
  document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('#langtoggle button');if(b)setTimeout(function(){brand(b.getAttribute('data-lang'))},0);});
  document.getElementById('ukexit').addEventListener('click',function(){try{sessionStorage.clear()}catch(e){}try{history.replaceState(null,'','/')}catch(e){}location.replace('https://www.google.com/search?q=weather+nairobi');});
})();
</script>
'''.replace('__NAMES__', json.dumps(NAMES, ensure_ascii=False)).replace('__SUBS__', json.dumps(SUBS, ensure_ascii=False))
k = s.rindex('</body>')
s = s[:k] + EXTRA + s[k:]
s = '<!-- GENERATED by scripts/build_talk_guide.py from hub2/public/field-guide/index.html — edit the source, then rebuild. -->\n' + s

# Write the app
os.makedirs(os.path.join(OUT, 'icons'), exist_ok=True)   # files are overwritten in place
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(s)
for f in os.listdir(os.path.join(SRC, 'icons')):
    shutil.copy(os.path.join(SRC, 'icons', f), os.path.join(OUT, 'icons', f))

man = json.load(open(os.path.join(SRC, 'manifest.webmanifest'), encoding='utf-8'))
man.update({'name': 'What is SRHR? · SRHR Ni Nini?', 'short_name': 'SRHR Ni Nini?',
            'description': 'Eight short, self-paced modules on SRHR built around one Kenyan family — part of UkweliSRHR.',
            'start_url': './index.html', 'scope': './'})
open(os.path.join(OUT, 'manifest.webmanifest'), 'w', encoding='utf-8').write(json.dumps(man, indent=2, ensure_ascii=False) + '\n')

art = json.load(open(os.path.join(SRC, 'art/manifest.json')))
src_ver = re.search(r"imaarisha-fieldguide-v(\d+)", open(os.path.join(SRC, 'sw.js')).read())
ver = src_ver.group(1) if src_ver else '1'
# add a short content hash so any change to the community build refreshes the offline copy
import hashlib
ver += '-' + hashlib.sha1(s.encode('utf-8')).hexdigest()[:8]
SW = '''/* What is SRHR? — community guide service worker (offline-first). GENERATED by scripts/build_talk_guide.py */
const CACHE = 'ukweli-talk-v__VER__';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-192.png', './icons/icon-maskable-512.png'];
const ART = '__ART__';
const ART_FILES = __LIST__;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS).then(() =>
    // best-effort: illustrations from the hub, so the guide shows pictures offline
    Promise.all(ART_FILES.map((f) => fetch(ART + f, { mode: 'no-cors' }).then((r) => c.put(ART + f, r)).catch(() => {})))
  )).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ukweli-talk-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.url.startsWith(ART)) {
    e.respondWith(caches.match(req.url).then((hit) => hit || fetch(req.url, { mode: 'no-cors' }).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req.url, cp)); return r; })));
    return;
  }
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/talk/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return res; })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return res; })));
});
'''.replace('__VER__', ver).replace('__ART__', HUB_ART).replace('__LIST__', json.dumps(art))
open(os.path.join(OUT, 'sw.js'), 'w', encoding='utf-8').write(SW)
print(f'Built {os.path.relpath(OUT, ROOT)}/ — {len(s)//1024} KB, {n_art} illustrations from the hub, {len(art)} cached for offline.')
