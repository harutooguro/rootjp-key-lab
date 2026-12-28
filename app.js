(() => {
'use strict';
const $=id=>document.getElementById(id),scene=$('scene');
let mode='symmetric',phase=0,busy=false,lesson=new CryptoHandsOn.CryptoLesson(mode),message='明日、図書館で会おう。',lastDrag=0;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const points=()=>({share:[matchMedia('(max-width:600px)').matches?30:33,53],lock:[22,71],send:[78,71],open:[78,71]});
function point(percent){return {x:scene.clientWidth*percent[0]/100,y:scene.clientHeight*percent[1]/100};}
function center(el){const a=el.getBoundingClientRect(),b=scene.getBoundingClientRect();return{x:a.left+a.width/2-b.left,y:a.top+a.height/2-b.top};}
function target(){return point(points()[['write','share','lock','send','open','done'][phase]]||[22,71]);}
function render(){
const pub=mode==='public';
for(const name of ['symmetric','public']){$(name).classList.toggle('selected',mode===name);$(name).setAttribute('aria-pressed',String(mode===name));$(name).disabled=busy;}
for(const id of ['friend-key','your-key'])$(id).querySelector('use').setAttribute('href',pub?'#key-public':'#key');
$('reset').disabled=busy;$('action').disabled=busy;
$('friend-key').hidden=phase<1;$('your-key').hidden=phase<2;$('secret-key').hidden=!pub||phase<1;
$('friend-key').querySelector('span').textContent=pub?'公開鍵':'共通鍵';$('your-key').querySelector('span').textContent=pub?'公開鍵':'共通鍵';
$('friend-key').setAttribute('aria-label',phase===1?'公開鍵または共通鍵をあなたに渡す':'この鍵で復号を試す');
$('letter').classList.toggle('locked',phase===3||phase===4);$('letter').classList.toggle('delivered',phase>=4);$('letter').classList.toggle('opened',phase===5);
$('letter-mark').textContent=phase===5?'✓':'✎';
const labels=['手紙を書く','鍵を渡す','鍵をかける','手紙を渡す','鍵を開ける','もう一通'];
$('action').replaceChildren(document.createTextNode(busy?'…':labels[phase]));
const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');const use=document.createElementNS(svg.namespaceURI,'use');use.setAttribute('href','#arrow');svg.append(use);$('action').append(svg);
$('letter').setAttribute('aria-label',phase===3?'鍵をかけた手紙を友達へ渡す':phase===5?'届いた手紙を読む':'手紙');
scene.querySelectorAll('.prop').forEach(el=>{el.disabled=busy;el.classList.remove('available');});
const active=phase===0?'letter':phase===1?'friend-key':phase===2?'your-key':phase===3?'letter':phase===4?(pub?'secret-key':'friend-key'):'letter';$(active).classList.add('available');
const t=target();$('target').style.left=t.x+'px';$('target').style.top=t.y+'px';$('target').hidden=phase===0||phase===5;
scene.querySelectorAll('.progress span').forEach((el,i)=>{el.classList.toggle('current',i===Math.min(phase,4));el.classList.toggle('done',i<phase);});
$('accessible-status').textContent=labels[phase]+(phase===1?'。友達の鍵をあなた側の点線へドラッグできます。':phase===2?'。あなたの鍵を手紙へドラッグできます。':phase===3?'。手紙を友達へドラッグできます。':phase===4?'。友達の鍵を手紙へドラッグできます。':'');
}
async function fly(el,to,from){const start=from||center(el);const ghost=el.cloneNode(true);ghost.removeAttribute('id');ghost.classList.remove('available','dragging','delivered');ghost.classList.add('flight');ghost.setAttribute('aria-hidden','true');ghost.style.left=start.x+'px';ghost.style.top=start.y+'px';ghost.style.width=el.offsetWidth+'px';ghost.style.height=el.offsetHeight+'px';scene.append(ghost);scene.classList.add('reaching');
const dx=to.x-start.x,dy=to.y-start.y;try{await ghost.animate([{transform:'translate(-50%,-50%) rotate(-8deg)'},{transform:`translate(calc(-50% + ${dx*.5}px),calc(-50% + ${dy*.5-60}px)) rotate(8deg)`,offset:.5},{transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(0deg)`}],{duration:reduced?1:1050,easing:'ease-in-out',fill:'forwards'}).finished;}finally{ghost.remove();scene.classList.remove('reaching');}}
async function envelopeMotion(kind){const letter=$('letter');letter.classList.add(kind);try{await letter.animate([{filter:'drop-shadow(0 0 0 transparent)'},{filter:'drop-shadow(0 0 12px #e2483d66)'},{filter:'drop-shadow(0 0 0 transparent)'}],{duration:reduced?1:1000}).finished;}finally{letter.classList.remove(kind);}}
function usable(id){return phase===1?id==='friend-key':phase===2?id==='your-key':phase===3?id==='letter':phase===4?['friend-key','secret-key','your-key'].includes(id):false;}
function edit(read=false){$('message').value=message;$('message').readOnly=read;$('commit').textContent=read?'閉じる':'できた';$('editor').dataset.read=String(read);$('editor').showModal();if(!read)$('message').focus();}
function reset(next=mode){mode=next;phase=0;lesson=new CryptoHandsOn.CryptoLesson(mode);$('notice').textContent='';$('error').hidden=true;render();}
async function activate(id,from){if(busy)return;if(phase===0){if(id==='letter'||id==='action')edit();return;}if(phase===5){if(id==='letter')edit(true);else reset();return;}if(phase===2&&id==='letter'){edit();return;}
const correct=phase===1?id==='friend-key':phase===2?id==='your-key':phase===3?id==='letter':phase===4?['friend-key','secret-key','your-key'].includes(id):false;if(!correct)return;
busy=true;$('notice').textContent='';$('error').hidden=true;render();
try{const el=$(id);if(phase===1){await fly(el,target(),from);lesson.share();phase=2;}
else if(phase===2){await lesson.encrypt(message);await fly(el,target(),from);await envelopeMotion('sealing');phase=3;}
else if(phase===3){$('letter').classList.add('dragging');await fly(el,target(),from);phase=4;}
else if(phase===4){await fly(el,target(),from);const choice=mode==='public'&&id!=='secret-key'?'public':'correct';message=await lesson.decrypt(choice);await envelopeMotion('unsealing');phase=5;}
}catch(err){if(err.code==='KEY_MISMATCH'){$('notice').textContent='× 開かない';await $('letter').animate([{translate:'-6px'},{translate:'6px'},{translate:'-6px'},{translate:'0px'}],{duration:reduced?1:350}).finished;}else{$('error').textContent=err.code==='MESSAGE_LENGTH'?'短い手紙を書いてください。':'暗号処理が使えません。localhostまたはHTTPSで開いてください。';$('error').hidden=false;}}
finally{$('letter').classList.remove('dragging');busy=false;render();if(phase===5)edit(true);}}
$('action').addEventListener('click',()=>activate(['letter','friend-key','your-key','letter',mode==='public'?'secret-key':'friend-key','action'][phase]));
$('reset').addEventListener('click',()=>{if(!busy)reset();});for(const m of ['symmetric','public'])$(m).addEventListener('click',()=>{if(!busy)reset(m);});
$('close').addEventListener('click',()=>$('editor').close());
$('letter-form').addEventListener('submit',async ev=>{ev.preventDefault();if($('editor').dataset.read==='true'){$('editor').close();return;}if(!$('message').value.trim()){$('message').focus();return;}message=$('message').value;$('editor').close();if(phase===0){busy=true;render();try{await lesson.prepare();phase=1;}catch{$('error').textContent='暗号機能が利用できません。localhostまたはHTTPSで開いてください。';$('error').hidden=false;}finally{busy=false;render();}}else{lesson.clearMessage();phase=2;render();}});
for(const el of scene.querySelectorAll('.prop')){el.addEventListener('click',()=>{if(Date.now()-lastDrag>400)activate(el.id);});let drag=null;
el.addEventListener('pointerdown',ev=>{if(busy||!usable(el.id)||ev.button!==0)return;const b=scene.getBoundingClientRect();drag={x:ev.clientX-b.left,y:ev.clientY-b.top,startX:ev.clientX,startY:ev.clientY,ghost:null};el.setPointerCapture(ev.pointerId);});
el.addEventListener('pointermove',ev=>{if(!drag)return;if(!drag.ghost&&Math.hypot(ev.clientX-drag.startX,ev.clientY-drag.startY)<7)return;if(!drag.ghost){drag.ghost=el.cloneNode(true);drag.ghost.removeAttribute('id');drag.ghost.classList.remove('available','delivered');drag.ghost.classList.add('flight');drag.ghost.setAttribute('aria-hidden','true');drag.ghost.style.width=el.offsetWidth+'px';scene.append(drag.ghost);el.classList.add('dragging');$('target').classList.add('guiding');}const b=scene.getBoundingClientRect();drag.x=ev.clientX-b.left;drag.y=ev.clientY-b.top;drag.ghost.style.left=drag.x+'px';drag.ghost.style.top=drag.y+'px';const t=target();$('target').classList.toggle('near',Math.hypot(drag.x-t.x,drag.y-t.y)<$('target').offsetWidth*.7);});
const end=ev=>{if(!drag)return;const d=drag;drag=null;el.classList.remove('dragging');$('target').classList.remove('guiding','near');if(d.ghost){d.ghost.remove();lastDrag=Date.now();const t=target();if(ev.type!=='pointercancel'&&Math.hypot(d.x-t.x,d.y-t.y)<$('target').offsetWidth*.7)activate(el.id,{x:d.x,y:d.y});}};el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);}
window.addEventListener('resize',()=>{if(!busy)render();});
render();
})();
