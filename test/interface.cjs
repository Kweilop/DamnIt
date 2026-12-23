// Parcours complet de l'interface dans la vraie application.
// Usage : node test/interface.cjs [chemin de DamnIt.exe]   (sans chemin : version de développement)
const { _electron } = require('playwright-core');
const fs = require('fs'), os = require('os'), path = require('path');
const exe = process.argv[2], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'damnit-')), shots = process.env.CAPTURES || tmp, racine = path.join(__dirname, '..');
let echecs = 0;
(async()=>{const ud = path.join(tmp, 'profil'), proj = path.join(tmp, 'essai.damnit'); fs.mkdirSync(shots, { recursive: true });
 const go=()=>_electron.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--user-data-dir=' + ud, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(exe ? [] : [racine])], executablePath: exe || require('electron') });
 let app=await go(),w=await app.firstWindow();const errs=[],hook=w=>{w.setDefaultTimeout(6000);w.on('pageerror',e=>errs.push(e.stack));w.on('console',m=>m.type()==='error'&&errs.push(m.text()))};hook(w);
 const P=f=>w.evaluate(f),ok=(n,c,x='')=>{ if (!c) echecs++; console.log(c ? 'ok   ' : 'ÉCHEC', n, x); };
 await w.waitForFunction(()=>document.documentElement.dataset.pret);ok('démarre sur 8 bandes vides',await P(()=>!document.querySelector('dialog')&&__damnit.S.project.tracks.every(t=>!t.clips.length)));
 await w.click('text="Nouvelle track"');await w.click('dialog >> text=Hardcore');await w.screenshot({path: path.join(shots, 'nouvelle.png')});await w.click('text="Commencer"');await w.waitForTimeout(200);ok('nouvelle track vide',await P(()=>__damnit.S.project.bpm===175&&__damnit.S.project.tracks.every(t=>!t.clips.length)));await w.click('#kicks >> text="Raw"');
 // glisser un kick sur la bande
 await w.dragAndDrop('.pad:has-text("Griffe")','.lane[data-i="0"]',{targetPosition:{x:200,y:20}});await w.waitForTimeout(200);
 let c=await P(()=>__damnit.S.project.tracks[0].clips[0]);ok('glisser kick',c&&c.sound==='kick:griffe'&&c.notes.length===0);await w.screenshot({path: path.join(shots, 'motif.png')});
 { const q=await w.locator('.grille').boundingBox(),k=await w.locator('.grille canvas').boundingBox();for(let i=0;i<4;i++){await w.mouse.click(k.x+50+i*(k.width-46)/4,q.y+q.height/2);await w.waitForTimeout(80)} await w.screenshot({path: path.join(shots, 'motif.png')}); }
 ok('écrire 4 coups',await P(()=>{const n=__damnit.S.project.tracks[0].clips[0].notes;return n.map(k=>k.t).join()==='0,1,2,3'&&n.every(k=>k.n===n[0].n)}),await P(()=>JSON.stringify(__damnit.S.project.tracks[0].clips[0].notes)));
 const a=c.start;let b=await w.locator('.clip').boundingBox();
 await w.mouse.move(b.x+20,b.y+15);await w.mouse.down();await w.mouse.move(b.x+84,b.y+70,{steps:6});await w.mouse.up();await w.waitForTimeout(150);
 c=await P(()=>__damnit.S.project.tracks[1].clips[0]);ok('déplacer vers bande 2',c&&c.start>a,c&&c.start);
 await w.keyboard.press('Control+z');ok('annuler',await P(()=>__damnit.S.project.tracks[0].clips.length===1));await w.keyboard.press('Control+y');
 b=await w.locator('.clip').boundingBox();await w.mouse.move(b.x+b.width-3,b.y+15);await w.mouse.down();await w.mouse.move(b.x+b.width+61,b.y+15,{steps:5});await w.mouse.up();await w.waitForTimeout(100);
 ok('allonger',await P(()=>__damnit.S.project.tracks[1].clips[0].len)>4);
 // position + couper
 b=await w.locator('.clip').boundingBox();const r=await w.locator('#ruler').boundingBox();await w.mouse.click(b.x+b.width/2,r.y+30);await w.keyboard.press('c');await w.waitForTimeout(150);ok('couper',await P(()=>__damnit.S.project.tracks[1].clips.length)===2);
 await w.click('.clip >> nth=0',{position:{x:12,y:12}});await w.keyboard.press('Control+d');await w.waitForTimeout(100);ok('dupliquer',await P(()=>__damnit.S.project.tracks[1].clips.length)===3);await w.keyboard.press('Delete');await w.waitForTimeout(100);ok('effacer',await P(()=>__damnit.S.project.tracks[1].clips.length)===2);
 // boucle
 await w.mouse.move(r.x+4,r.y+20);await w.mouse.down();await w.mouse.move(r.x+130,r.y+20,{steps:4});await w.mouse.up();await w.waitForTimeout(100);ok('boucle',await P(()=>__damnit.S.project.loop.on&&__damnit.S.project.loop.b>0),JSON.stringify(await P(()=>__damnit.S.project.loop)));
 await P(()=>{__damnit.S.project.loop={on:true,a:0,b:2};__damnit.engine.pos=0});await w.keyboard.press('Space');await w.waitForTimeout(2600);const bt=await P(()=>__damnit.engine.beat());ok('tourne en boucle',bt<=2.05&&await P(()=>__damnit.engine.playing),bt);await w.keyboard.press('Space');
 // note au clavier dans l'éditeur, effet, remplacement
 await w.click('.head .nom >> nth=1');await w.click('.pad:has-text("Béton")');await w.click('#kicks >> text="Remplacer"');await w.waitForTimeout(100);ok('remplacer kick',await P(()=>__damnit.S.project.tracks[1].clips.every(c=>c.sound==='kick:beton')));
 await w.click('role=tab[name="Gestion du son"]');await w.locator('.fx input[aria-label="Distorsion"]').fill('0.5');ok('effet',await P(()=>__damnit.S.project.tracks[1].fx.drive)===0.5);
 await w.selectOption('.fx select[aria-label="Cible de la modulation"]','filtre');ok('modulation',await P(()=>__damnit.S.project.tracks[1].fx.mod)==='filtre');
 await w.dblclick('.lane[data-i="4"]',{position:{x:300,y:20}});await w.waitForTimeout(200);const g=await w.locator('.grille canvas').boundingBox();const gb=await w.locator('.grille').boundingBox();await w.mouse.click(gb.x+200,gb.y+100);await w.waitForTimeout(150);ok('ajouter note',await P(()=>__damnit.S.project.tracks[4].clips[0].notes.length)===1);
 await w.mouse.click(gb.x+200,gb.y+100,{button:'right'});await w.waitForTimeout(100);ok('effacer note',await P(()=>__damnit.S.project.tracks[4].clips[0].notes.length)===0);await w.mouse.click(gb.x+260,gb.y+100);
 // potard : glisser vers le haut augmente la valeur, double-clic la remet à l’origine
 await w.click('role=tab[name="Gestion du son"]');{const k=w.locator('.fx input[aria-label="Réverbération"]');await k.dblclick();const v0=+await k.inputValue(),q=await k.boundingBox(),x=q.x+q.width/2,y=q.y+q.height/2;await w.mouse.move(x,y);await w.mouse.down();await w.mouse.move(x,y-60,{steps:4});await w.mouse.up();const v1=+await k.inputValue();await k.dblclick();ok('potard',v0===0&&v1>0.25&&v1<0.45&&+await k.inputValue()===0,[v0,v1]);}
 // import kicks originaux
 await w.click('#kicks >> text="Uptempo"');await w.waitForTimeout(100);await w.click('.pad:has-text("Tight")');await w.click('.head .nom >> nth=0');await w.click('#kicks >> text="Poser"');ok('kick original',await P(()=>__damnit.S.project.tracks[0].clips[0]?.sound),await P(()=>__damnit.S.project.tracks[0].clips[0]?.sound));
 // synthés originaux
 await w.locator('.item:has-text("Screech Terror")').dragTo(w.locator('.lane[data-i="3"]'),{targetPosition:{x:30,y:20}});await w.waitForTimeout(250);
 { const q=await w.locator('.grille').boundingBox();await w.mouse.click(q.x+60,q.y+q.height/2);await w.waitForTimeout(150); }
 const te=await P(()=>__damnit.S.project.tracks[3].clips[0]);ok('screech original posé et joué',te&&te.start===0&&te.notes.length===1&&te.notes[0].n>=60&&te.notes[0].n<=74,JSON.stringify(te?.notes));await w.screenshot({path: path.join(shots, 'synths.png')});
 const nv=await P(async()=>{const D=__damnit,o={};for(const s of D.sounds().filter(s=>s.melodic||s.notes)){const p=structuredClone(D.S.project);p.tracks.forEach(t=>{t.clips=[]});const n=s.melodic?s.notes[1]:60;p.tracks[0].clips=[{id:'x',type:'notes',sound:s.id,start:0,len:4,loop:4,gain:1,fadeIn:0,fadeOut:0,sweep:null,notes:[{t:0,d:1,n,v:1}]}];const c=await D.renderProject(p,{from:0,to:2,tail:0,dry:true});let m=0;for(const v of c[0])m=Math.max(m,Math.abs(v));o[s.name]=+m.toFixed(2)}return o});
 ok('36 sons originaux audibles',Object.keys(nv).length===36&&Object.values(nv).every(v=>v>0.05&&v<=1),JSON.stringify(nv));
 // changement de module, clavier
 await w.click('nav >> text="Son"');await w.keyboard.down('KeyS');await w.waitForTimeout(250);const lv=await P(()=>__damnit.engine.level(__damnit.engine.mixer.an));await w.keyboard.up('KeyS');ok('clavier musical',lv>0.02,lv);await w.screenshot({path: path.join(shots, '8-clavier.png')});
 await w.click('#son >> text="Garder ce son" >> nth=0');await w.waitForTimeout(150);ok('garder son',await P(()=>__damnit.S.project.sounds.length)===1);
 await w.selectOption('#son select[aria-label="Ouvrir un son"]','smp:clap909');await w.waitForTimeout(200);const o=await w.locator('.onde').boundingBox();await w.mouse.move(o.x+100,o.y+50);await w.mouse.down();await w.mouse.move(o.x+300,o.y+50,{steps:4});await w.mouse.up();await w.click('text=Garder la sélection');await w.waitForTimeout(100);
 for(const f of ['Inverser','Normaliser']){await w.click(`.effets >> text="${f}"`);await w.waitForTimeout(150)}for(const f of ['Hauteur','Durée','Écho','Hachage rythmé']){await w.click(`.effets >> text="${f}"`);await w.click('text="Appliquer"');await w.waitForTimeout(200)}
 await w.click('text=En faire un kick');await w.waitForTimeout(100);ok('mon kick',await P(()=>__damnit.S.project.sounds.some(s=>s.cat==='kick')));
 await w.screenshot({path: path.join(shots, '9-modif.png')});
 // sauver, rouvrir
 const st=await P(()=>JSON.stringify([__damnit.S.project.tracks,__damnit.S.project.sounds]));
 await app.evaluate(({dialog},proj)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:proj});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[proj]})},proj);
 await w.keyboard.press('Control+s');await w.waitForSelector('text=Projet enregistré');await w.keyboard.press('Control+o');await w.waitForTimeout(700);ok('rouvrir identique',st===await P(()=>JSON.stringify([__damnit.S.project.tracks,__damnit.S.project.sounds])),await P(()=>__damnit.S.project.name));
 // enregistrement au micro sur la bande 8, puis track entière exportée en court
 await w.click('.arm >> nth=7');await w.keyboard.press('r');await w.waitForTimeout(4500);await w.keyboard.press('r');await w.waitForTimeout(500);
 const pr=await P(()=>{const S=__damnit.S;const c=S.project.tracks[7].clips.at(-1);return c&&[c.type,c.len]});ok('prise au micro',pr&&pr[0]==='audio'&&pr[1]>2,JSON.stringify(pr));await w.click('.arm >> nth=7');
await w.mouse.dblclick(r.x+r.width/3,r.y+12);await w.click('.reperes >> text="Drop"');ok('repère',await P(()=>__damnit.S.project.markers[0]?.name)==='Drop');
 const mix=await P(async()=>{const D=__damnit,p=structuredClone(D.S.project),c=p.tracks[1].clips[0],ch=await D.renderProject(p,{from:c.start,to:c.start+c.len,tail:0});let m=0,e=0;for(const v of ch[0]){m=Math.max(m,Math.abs(v));e+=v*v}return [m,Math.sqrt(e/ch[0].length)]});ok('rendu audio',mix[0]>0.3&&mix[0]<=1&&mix[1]>0.05,mix.map(v=>v.toFixed(2)).join(' / '));
 // reprise après arrêt brutal
 await w.click('.head .nom >> nth=3');await w.click('.tr >> nth=3');await w.locator('.tr input >> nth=3').fill('0.3');await w.waitForTimeout(4600);await app.evaluate(({app})=>app.exit(0));
 app=await go();w=await app.firstWindow();hook(w);await w.waitForSelector('text=Reprendre là où');await w.click('text="Reprendre"');await w.waitForTimeout(500);ok('reprise',await P(()=>__damnit.S.project.tracks[3].vol)===0.3);
 await w.setViewportSize?.({width:1180,height:700}).catch(()=>{});await w.waitForTimeout(400);await w.screenshot({path: path.join(shots, '10-petit.png')});
 ok('aucune erreur dans la console', !errs.length, errs.join('\n'));await app.evaluate(({app})=>app.exit(0));process.exit(echecs?1:0);
})().catch(e=>{console.log('ÉCHEC',e.message.slice(0,600));process.exit(1)});
