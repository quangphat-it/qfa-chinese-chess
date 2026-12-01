import './style.css';
import './overlays.css';
import { INITIAL_FEN, parseFen, toFen, legalMoves, applyMove, inCheck, validatePosition, outcome } from './rules.js';
import { EngineClient } from './engine-client.js';
import { createStorage } from './storage.js';
import { describeMove, kingSquare, soundFor } from './game-events.js';
import { createSound } from './audio.js';
import { createMotion, slideDuration } from './motion.js';
import { createTour } from './tour.js';
import { createSoundPanel, createHelpDialog, createFenDialog } from './overlays.js';
import { TOUR_STEPS, QUICK_GUIDE, FEN_PROMPTS } from './guide.js';

const names={K:'帥',A:'仕',B:'相',N:'傌',R:'俥',C:'炮',P:'兵',k:'將',a:'士',b:'象',n:'馬',r:'車',c:'砲',p:'卒'};
const pieceNames={K:'Tướng Đỏ',A:'Sĩ Đỏ',B:'Tượng Đỏ',N:'Mã Đỏ',R:'Xe Đỏ',C:'Pháo Đỏ',P:'Tốt Đỏ',k:'Tướng Đen',a:'Sĩ Đen',b:'Tượng Đen',n:'Mã Đen',r:'Xe Đen',c:'Pháo Đen',p:'Tốt Đen'};
const sideName=s=>s==='r'?'Đỏ':'Đen';
const opposite=s=>s==='r'?'b':'r';
const sideOf=p=>p===p.toUpperCase()?'r':'b';
const squareName=i=>String.fromCharCode(97+i%9)+Math.floor(i/9);
const indexOf=s=>(s.charCodeAt(0)-97)+Number(s[1])*9;
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pieceHtml=p=>`<span class="piece ${sideOf(p)==='r'?'red':'black'}">${names[p]||p}</span>`;
const icon=path=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const icons={
 help:icon('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6"/><path d="M12 17h.01"/>'),
 sound:icon('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
 muted:icon('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5m0-5-5 5"/>'),
 undo:icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
 reset:icon('<path d="M5 4v16"/><path d="m19 6-8 6 8 6z"/>'),
 next:icon('<path d="M12 5v14M5 12h14"/>'),
 flip:icon('<path d="M7 4v14m0 0-3-3m3 3 3-3"/><path d="M17 20V6m0 0-3 3m3-3 3 3"/>'),
 chevron:icon('<path d="m6 9 6 6 6-6"/>'),
};
const engine=new EngineClient(),base=import.meta.env?.BASE_URL||'/';
const storage=createStorage(),sound=createSound({storage}),motion=createMotion();
let initialFen=INITIAL_FEN,state=parseFen(initialFen),history=[],player='r',timeMs=500,selected=null,editing=false,editorPiece='R',editorTurn='r',draft=null,flipped=false,requestId=0,thinking=false,error='',errorDetail='',notice='',finished=null,fenError='',fenText=null,fenCopyMessage='';
// Tour and help dialog lock the board and pause the bot; panelOpen is the mobile settings drawer.
const locks=new Set();let panelOpen=true,panelBeforeTour=true;
let fenPromptKind='position',fenPromptMessage='';
const fenPromptDrafts=Object.fromEntries(Object.entries(FEN_PROMPTS).map(([key,prompt])=>[key,prompt.text]));

const boardSvg=()=>{
 let lines='';
 for(let y=1.5;y<9;y++)lines+=`<line x1=".5" y1="${y}" x2="8.5" y2="${y}"/>`;
 for(let x=1.5;x<8;x++)lines+=`<line x1="${x}" y1=".5" x2="${x}" y2="4.5"/><line x1="${x}" y1="5.5" x2="${x}" y2="9.5"/>`;
 lines+='<path d="M3.5 .5 5.5 2.5 M5.5 .5 3.5 2.5 M3.5 7.5 5.5 9.5 M5.5 7.5 3.5 9.5"/>';
 for(const [x,y] of [[1,2],[7,2],[1,7],[7,7],[0,3],[2,3],[4,3],[6,3],[8,3],[0,6],[2,6],[4,6],[6,6],[8,6]])for(const dx of [-1,1])if(x+dx>=0&&x+dx<9)for(const dy of [-1,1])lines+=`<path class="star" d="M${x+.5+dx*.09} ${y+.5+dy*.24} V${y+.5+dy*.09} H${x+.5+dx*.24}"/>`;
 return `<svg class="board-svg" viewBox="0 0 9 10" aria-hidden="true"><rect class="edge" x=".5" y=".5" width="8" height="9"/>${lines}<text class="river-text" x="2.5" y="5.13">楚 河</text><text class="river-text" x="6.5" y="5.13">漢 界</text></svg>`;
};

function cancelSearch(){requestId++;thinking=false;engine.stop();}
// Called whenever the position is replaced, so no move effect or sound from the old position lands on it.
function resetFeedback(){motion.clear();sound.stopAll();}
function position(){return editing?draft:state;}
function deriveOutcome(){finished=outcome(state);}
function message(){
 if(error)return `<div class="status error" role="alert">${escape(error)}${errorDetail?`<br><span class="hint">Chi tiết kỹ thuật: ${escape(errorDetail)}</span>`:''}${!editing?'<div class="status-actions"><button data-action="retry">Thử lại</button></div>':''}</div>`;
 if(editing)return `<div class="status" role="status">${escape(notice||'Chọn quân ở bảng rồi chọn giao điểm để đặt. Chọn “Xóa quân” để xóa.')}</div>`;
 if(finished)return `<div class="status is-result ${finished.winner===player?'is-win':'is-loss'}" role="status"><strong>${sideName(finished.winner)} thắng.</strong> ${finished.reason==='checkmate'?'Chiếu hết.':sideName(state.turn)+' không còn nước hợp lệ (không bị chiếu) nên thua.'}</div>`;
 const check=inCheck(state,state.turn)?'<strong class="check-label">'+sideName(state.turn)+' đang bị chiếu.</strong> ':'';
 if(thinking)return `<div class="status is-thinking${check?' is-check':''}" role="status">${check}Máy đang tính nước…<br><span class="hint">Bạn vẫn có thể đi lại hoặc bắt đầu ván mới.</span></div>`;
 if(locks.size&&state.turn!==player)return `<div class="status" role="status">Máy tạm dừng trong lúc bạn xem hướng dẫn.</div>`;
 return `<div class="status${check?' is-check':''}" role="status">${notice?escape(notice)+'<br>':''}${check?'<strong class="check-label">Đang bị chiếu.</strong> ':''}${state.turn===player?'Đến lượt bạn. Chọn quân để xem nước hợp lệ.':'Đến lượt máy.'}</div>`;
}
// render() replaces #app, so keyboard focus (and the FEN caret) is carried over to the rebuilt control.
function captureFocus(){
 const el=document.activeElement;if(!el||!document.querySelector('#app').contains(el)&&!fenDialog.contains(el))return null;
 const key=['square','action','piece','side'].find(k=>el.dataset?.[k]!==undefined),selector=key?`[data-${key}="${el.dataset[key]}"]`:el.id?'#'+el.id:null;
 return selector&&{selector,range:['fen','fen-prompt'].includes(el.id)?[el.selectionStart,el.selectionEnd,el.scrollTop]:null};
}
function restoreFocus(saved){
 if(!saved)return;const el=[saved.selector,`[data-action="${editing?'edit':'play'}"]`].map(s=>document.querySelector(s)).find(e=>e&&!e.disabled);if(!el)return;
 el.focus({preventScroll:true});if(saved.range&&['fen','fen-prompt'].includes(el.id))[el.selectionStart,el.selectionEnd,el.scrollTop]=saved.range;
}
function squaresHtml(){
 const s=position(),legal=!editing&&selected!==null?legalMoves(state).filter(m=>indexOf(m.slice(0,2))===selected):[];
 const targets=new Set(legal.map(m=>indexOf(m.slice(2,4)))),last=!editing&&history.at(-1)?.move;
 const lastFrom=last?indexOf(last.slice(0,2)):-1,lastTo=last?indexOf(last.slice(2)):-1;
 const checked=!editing&&inCheck(state,state.turn)?kingSquare(state,state.turn):-1;
 return Array.from({length:90},(_,j)=>{
  const rank=flipped?Math.floor(j/9):9-Math.floor(j/9),file=flipped?8-j%9:j%9,i=rank*9+file,p=s.board[i];
  const classes=['square',selected===i&&'selected',targets.has(i)&&(p?'legal capture':'legal'),i===lastFrom&&'last-from',i===lastTo&&'last-to',i===checked&&'in-check'].filter(Boolean).join(' ');
  const label=`${squareName(i)}${p?', '+pieceNames[p]:', trống'}${targets.has(i)?(p?', ăn được':', đi được'):''}${i===checked?', đang bị chiếu':''}`;
  return `<button class="${classes}" data-square="${i}" aria-label="${label}" aria-pressed="${selected===i}" title="${squareName(i)}${p?' · '+pieceNames[p]:''}">${p?pieceHtml(p):''}${targets.has(i)?'<span class="marker" aria-hidden="true"></span>':''}</button>`;
 }).join('');
}
function resultBanner(){
 if(editing||!finished)return '';
 return `<div class="result-banner ${finished.winner===player?'is-win':'is-loss'}" aria-hidden="true"><strong>${finished.winner===player?'Bạn thắng':'Máy thắng'}</strong><span>${sideName(finished.winner)} thắng · ${finished.reason==='checkmate'?'Chiếu hết':'Hết nước hợp lệ'}</span></div>`;
}
function playerLine(side,isBot){
 const turn=!editing&&!finished&&state.turn===side,busy=isBot&&thinking;
 const chip=turn?`<span class="turn-chip${busy?' is-thinking':''}">${isBot?(busy?'Đang tính…':locks.size?'Tạm dừng':'Đến lượt'):'Đến lượt bạn'}</span>`:'';
 const detail=isBot?`${escape(engine.label||'Engine cờ tướng')} · ${String(timeMs/1000).replace('.',',')} giây / nước`:editing?'Chế độ xếp thế':'Chọn quân, rồi chọn điểm đến';
 return `<div class="player-line${turn?' is-turn':''}${busy?' is-busy':''}"><span class="avatar ${side==='r'?'red':'black'}" aria-hidden="true">${names[side==='r'?'K':'k']}</span><strong>${isBot?'Máy':'Bạn'} · ${sideName(side)}</strong><small>${detail}</small>${chip}</div>`;
}
function boardActions(){
 const flip=`<button class="tool" data-action="flip" title="Đổi góc nhìn bàn cờ">${icons.flip}<span>Lật bàn</span></button>`;
 if(editing)return `<div class="board-actions is-editing" data-tour="actions">${flip}</div>`;
 return `<div class="board-actions" data-tour="actions"><button class="tool" data-action="undo" ${history.length?'':'disabled'}>${icons.undo}<span>Đi lại</span></button><button class="tool" data-action="reset" ${history.length?'':'disabled'}>${icons.reset}<span>Về thế đầu</span></button><button class="tool" data-action="new">${icons.next}<span>Ván mới</span></button>${flip}</div>`;
}
function fenDialogContent(){
 return `<p class="hint">Sao chép thế hiện tại để lưu lại, hoặc dán FEN có sẵn để luyện tiếp.</p><label for="fen">Chuỗi FEN</label><textarea id="fen" spellcheck="false">${escape(fenText ?? toFen(position()))}</textarea>${fenError?`<p class="hint field-error" role="alert">${escape(fenError)}</p>`:''}<div class="fen-actions"><button class="primary" data-action="import">Nạp vào bàn xếp thế</button><button data-action="copy">Sao chép FEN</button></div><p class="hint" role="status">${escape(fenCopyMessage)}</p>${fenPromptPanel()}`;
}
function fenPromptPanel(){
 return `<section class="fen-prompt-panel" aria-labelledby="fen-prompt-heading"><h2 id="fen-prompt-heading">Nhờ GPT soạn bài luyện</h2><p class="hint">Chọn mẫu, sửa phần trong ngoặc vuông rồi sao chép sang GPT. Khi có kết quả, dán riêng dòng FEN vào ô phía trên, nạp vào bàn và bấm “Bắt đầu luyện thế”.</p><label for="fen-prompt-kind">Bạn muốn luyện thế nào?</label><select id="fen-prompt-kind">${Object.entries(FEN_PROMPTS).map(([key,prompt])=>`<option value="${key}" ${fenPromptKind===key?'selected':''}>${prompt.label}</option>`).join('')}</select><label for="fen-prompt">Prompt gửi GPT · có thể chỉnh sửa</label><textarea id="fen-prompt" rows="8" spellcheck="false" aria-describedby="fen-prompt-note">${escape(fenPromptDrafts[fenPromptKind])}</textarea><button data-action="copy-fen-prompt">Sao chép prompt</button><p class="hint" id="fen-prompt-note">GPT có thể tạo thế sai luật hoặc lời giải chưa chính xác. Ứng dụng kiểm tra thế khi bắt đầu luyện; bạn có thể gửi thông báo lỗi lại cho GPT để sửa.</p><p class="hint" id="fen-prompt-status" role="status">${escape(fenPromptMessage)}</p></section>`;
}
function controlPanel(){
 const playerControl=`<label>Bạn cầm bên nào<div class="side-options"><button data-side="r" class="${player==='r'?'active':''}" aria-pressed="${player==='r'}"><span class="side-dot red" aria-hidden="true"></span>Đỏ</button><button data-side="b" class="${player==='b'?'active':''}" aria-pressed="${player==='b'}"><span class="side-dot black" aria-hidden="true"></span>Đen</button></div></label>`;
 const body=editing
  ?`<div class="palette" aria-label="Chọn quân cần đặt">${Object.keys(names).map(p=>`<button data-piece="${p}" class="${editorPiece===p?'active':''}" aria-label="Đặt ${pieceNames[p]}" aria-pressed="${editorPiece===p}">${pieceHtml(p)}</button>`).join('')}</div><div class="editor-tools"><button data-action="erase" class="${editorPiece===null?'active':''}" aria-pressed="${editorPiece===null}">Xóa quân</button><button data-action="clear">Xóa bàn</button><button data-action="standard">Thế khai cuộc</button></div><div class="field-stack"><label>Bên đến lượt đi trước<select id="turn"><option value="r" ${editorTurn==='r'?'selected':''}>Đỏ</option><option value="b" ${editorTurn==='b'?'selected':''}>Đen</option></select></label>${playerControl}</div><div class="controls"><button class="primary" data-action="start-practice">Bắt đầu luyện thế</button><button class="subtle" data-action="cancel-edit">Quay lại ván đang chơi</button></div>`
  :`<div class="field-stack" data-tour="setup">${playerControl}<label>Thời gian máy tính mỗi nước<select id="budget">${[[200,'Nhanh · 0,2 giây'],[500,'Vừa · 0,5 giây'],[1500,'Sâu hơn · 1,5 giây'],[3000,'Chậm · 3 giây']].map(([v,t])=>`<option value="${v}" ${timeMs===v?'selected':''}>${t}</option>`).join('')}</select></label></div><p class="hint">Sức chơi phụ thuộc thiết bị và thời gian tính. Không quy đổi Elo, không cam kết trình độ.</p>`;
 return `<section class="panel control-panel${panelOpen?'':' is-collapsed'}"><div class="panel-title"><h1>${editing?'Dựng một thế cờ':initialFen===INITIAL_FEN?'Ván cờ của bạn':'Luyện theo thế'}</h1><button class="icon-button panel-toggle" data-action="toggle-panel" aria-expanded="${panelOpen}" aria-controls="control-body" aria-label="${panelOpen?'Thu gọn thiết lập':'Mở thiết lập'}">${icons.chevron}</button></div><div class="panel-body" id="control-body"><div class="tabs" data-tour="modes" aria-label="Chế độ"><button data-action="play" class="${!editing?'active':''}" aria-pressed="${!editing}">Đấu với máy</button><button data-action="edit" class="${editing?'active':''}" aria-pressed="${editing}">Luyện theo thế</button></div>${body}<div class="fen-box" data-tour="fen"><button class="fen-launch" id="fen-toggle" data-action="fen" aria-haspopup="dialog" aria-controls="fen-dialog">Nhập / xuất thế FEN${icons.chevron}</button></div></div></section>`;
}
function historyPanel(){
 const root=parseFen(initialFen),moves=[...(root.turn==='b'?[{move:'…'}]:[]),...history],rows=[];for(let i=0;i<moves.length;i+=2)rows.push(`<li><span>${root.fullmove+i/2}.</span><code>${escape(moves[i].move)}</code><code>${escape(moves[i+1]?.move||'—')}</code></li>`);
 return `<section class="panel history-panel"><div class="panel-heading"><h2>Lịch sử nước đi</h2><span>${history.length} nước</span></div>${history.length?`<ol class="history" aria-label="Lịch sử UCCI">${rows.join('')}</ol>`:'<p class="empty-history">Chưa có nước nào. Nước đi của bạn và máy sẽ hiện ở đây theo tọa độ UCCI.</p>'}<div class="history-foot">Tọa độ UCCI · Ví dụ: h2e2</div></section>`;
}
function render(){
 const focus=captureFocus(),muted=sound.settings.muted||sound.settings.volume===0;
 document.querySelector('#app').innerHTML=`<div class="app-shell"${locks.size?' inert':''}><header class="topbar"><div class="brand"><div class="brand-mark" aria-hidden="true">棋</div><div class="brand-name">QFA Chess<span>Không gian luyện cờ tướng</span></div></div><div class="top-actions" data-tour="sound"><button class="ghost" data-action="help">${icons.help}<span>Hướng dẫn</span></button><button class="icon-button" data-action="sound" aria-haspopup="dialog" aria-label="Âm thanh: ${muted?'đang tắt':'đang bật'}" title="Âm thanh">${muted?icons.muted:icons.sound}</button></div></header><main class="workspace"><section class="board-section" aria-label="Bàn cờ">${playerLine(opposite(player),true)}<div class="board-frame" data-tour="board"><div class="board-inner${thinking?' is-waiting':''}">${boardSvg()}<div class="squares" role="group" aria-label="Các giao điểm bàn cờ">${squaresHtml()}</div><div class="file-labels" aria-hidden="true">${Array.from({length:9},(_,i)=>`<span>${String.fromCharCode(97+(flipped?8-i:i))}</span>`).join('')}</div><div class="rank-labels" aria-hidden="true">${Array.from({length:10},(_,i)=>`<span>${flipped?i:9-i}</span>`).join('')}</div>${resultBanner()}</div></div>${playerLine(player,false)}${message()}${boardActions()}<p class="board-caption">${editing?'Tọa độ cố định: a–i từ trái sang phải phía Đỏ, hàng 0–9 từ Đỏ lên Đen.':'Không còn nước hợp lệ là thua, kể cả khi không bị chiếu. Đi lại bất cứ lúc nào để thử cách chơi khác.'}</p></section><aside class="sidebar">${controlPanel()}${historyPanel()}</aside></main><footer class="footer"><span>QFA · Cờ tướng luyện tập</span><span>Không dùng LLM · <a href="${base}engine/Copying.txt" target="_blank" rel="noopener">Giấy phép engine GPL</a> · <a href="${base}engine/SOURCE.md" target="_blank" rel="noopener">Mã nguồn engine</a></span></footer></div>`;
 fenDialog.update(fenDialogContent());
 const list=document.querySelector('.history');if(list)list.scrollTop=list.scrollHeight;
 motion.apply(document.querySelector('#app'));
 restoreFocus(focus);
 tour.reposition();
}

async function requestBot(){
 deriveOutcome();if(editing||finished||state.turn===player||thinking||locks.size)return;
 const id=++requestId;thinking=true;error='';errorDetail='';render();
 try{
  const result=await engine.search({fen:initialFen,moves:history.map(h=>h.move),timeMs,requestId:id});
  if(id!==requestId||editing)return;
  thinking=false;
  if(result.requestId!==id)throw new Error('Engine trả về kết quả của lần tính khác.');
  if(!result.bestmove||!legalMoves(state).includes(result.bestmove))throw new Error('Engine không trả về nước hợp lệ.');
  commitMove(result.bestmove);render();
 }catch(e){if(id!==requestId)return;thinking=false;error='Không thể tính nước máy. '+(engine.lastWarning||'Vui lòng thử lại.');errorDetail=e.message||'';render();}
}
function commitMove(move){const before=state;state=applyMove(state,move);history.push({before:toFen(before),move});selected=null;notice='';deriveOutcome();feedback(describeMove(before,move,state));}
// Feedback for a confirmed move happens exactly once, here; renders only replay its visual offset.
function feedback(event){
 const landing=motion.reduced?0:slideDuration(event.from,event.to);
 motion.drop('select','targets');
 motion.play('move',{from:event.from,to:event.to,captured:event.captured&&{text:names[event.captured],red:sideOf(event.captured)==='r'}});
 if(event.check)motion.play('check',{king:event.checkedKing,delay:landing});
 if(event.result)motion.play('result',{delay:landing});
 sound.play(soundFor(event,player),{delay:landing*0.8/1000});
}
function start(fen){fenError='';fenText=null;cancelSearch();resetFeedback();initialFen=fen;state=parseFen(fen);history=[];selected=null;editing=false;error='';notice='';deriveOutcome();render();void requestBot();}
function editCurrent(){cancelSearch();resetFeedback();draft=parseFen(toFen(state));editorTurn=draft.turn;editing=true;selected=null;error='';notice='';render();}
function select(square){selected=square;if(square===null)motion.drop('select','targets');else{motion.play('select',{square});motion.play('targets');}}
function chooseSquare(i){
 if(locks.size)return;
 if(editing){fenError='';fenText=null;draft.board[i]=editorPiece||null;error='';notice='';render();return;}
 if(thinking||finished||state.turn!==player)return;
 if(selected!==null){const move=squareName(selected)+squareName(i);if(legalMoves(state).includes(move)){commitMove(move);render();void requestBot();return;}}
 const p=state.board[i];select(p&&sideOf(p)===player?(selected===i?null:i):null);render();
}
function lock(name){if(!locks.size)cancelSearch();locks.add(name);render();}
function unlock(name){locks.delete(name);render();if(!locks.size)void requestBot();}
async function handleAction(action){
 switch(action){
 case 'flip':flipped=!flipped;motion.clear();render();break;
 case 'new':start(INITIAL_FEN);break;
 case 'reset':start(initialFen);break;
 case 'undo':{
  if(!history.length)break;cancelSearch();resetFeedback();let entry=history.pop();state=parseFen(entry.before);
  while(history.length&&state.turn!==player){entry=history.pop();state=parseFen(entry.before);}
  selected=null;error='';notice='Đã đi lại. Chọn một phương án khác.';deriveOutcome();render();void requestBot();break;
 }
 case 'edit':if(!editing)editCurrent();break;
 case 'play':case 'cancel-edit':if(editing){editing=false;draft=null;error='';notice='';render();void requestBot();}break;
 case 'erase':editorPiece=null;render();break;
 case 'clear':fenError='';fenText=null;draft.board=Array(90).fill(null);notice='';error='';render();break;
 case 'standard':fenError='';fenText=null;draft=parseFen(INITIAL_FEN);editorTurn=draft.turn;notice='';error='';render();break;
 case 'start-practice':{
  draft.turn=editorTurn;const errors=validatePosition(draft);
  if(errors.length){error=errors.join(' ');errorDetail='';render();break;}start(toFen(draft));break;
 }
 case 'retry':error='';render();void requestBot();break;
 case 'fen':soundPanel.close();render();fenDialog.open();break;
 case 'import':{
  const raw=document.querySelector('#fen').value,fen=raw.trim();try{const imported=parseFen(fen);fenError='';fenText=null;cancelSearch();resetFeedback();draft=imported;editorTurn=imported.turn;editing=true;selected=null;error='';notice='Đã nạp FEN. Kiểm tra thế rồi bấm Bắt đầu luyện thế.';}catch(e){fenError='FEN không hợp lệ: '+e.message;fenText=raw;}render();if(fenError)fenDialog.open();else fenDialog.close();break;
 }
 case 'copy':{
  const text=document.querySelector('#fen');try{await navigator.clipboard.writeText(text.value);fenCopyMessage='Đã sao chép FEN.';render();}catch{const field=document.querySelector('#fen');field.focus();field.select();}break;
 }
 case 'copy-fen-prompt':{
  const text=fenPromptDrafts[fenPromptKind];
  try{await navigator.clipboard.writeText(text);fenPromptMessage='Đã sao chép prompt. Dán vào GPT để bắt đầu.';render();}
  catch{fenPromptMessage='Hãy sao chép thủ công phần prompt đã được chọn.';render();const field=document.querySelector('#fen-prompt');field.focus();field.select();}
  break;
 }
 case 'toggle-panel':panelOpen=!panelOpen;render();break;
 case 'help':soundPanel.close();help.open();break;
 case 'sound':soundPanel.toggle(document.querySelector('[data-action="sound"]'));break;
 }
}
const focusHelp=()=>document.querySelector('[data-action="help"]')?.focus({preventScroll:true});
const tour=createTour({document,steps:TOUR_STEPS,storage,fallbackFocus:focusHelp,
 onOpen(){soundPanel.close();panelBeforeTour=panelOpen;panelOpen=true;lock('tour');},
 onClose(){panelOpen=panelBeforeTour;unlock('tour');},
});
const help=createHelpDialog({document,sections:QUICK_GUIDE,onOpen:()=>lock('help'),
 // Starting the tour from the dialog keeps the board locked across the hand-over, so the bot never restarts in between.
 onClose(reason){if(reason==='tour')tour.start();unlock('help');if(reason!=='tour')focusHelp();},
});
const fenDialog=createFenDialog({document,onAction:action=>void handleAction(action),onInput:handleFieldInput,onChange:handleFieldChange,onClose:()=>document.querySelector('#fen-toggle')?.focus({preventScroll:true})});
const soundPanel=createSoundPanel({document,sound,onChange:render,returnFocus:()=>document.querySelector('[data-action="sound"]')?.focus({preventScroll:true})});
document.querySelector('#app').addEventListener('click',e=>{
 const cell=e.target.closest('[data-square]');if(cell){chooseSquare(Number(cell.dataset.square));return;}
 const piece=e.target.closest('[data-piece]');if(piece){editorPiece=piece.dataset.piece;render();return;}
 const side=e.target.closest('[data-side]');if(side){cancelSearch();resetFeedback();player=side.dataset.side;selected=null;error='';render();if(!editing)void requestBot();return;}
 const button=e.target.closest('[data-action]');if(button&&!button.disabled)void handleAction(button.dataset.action);
});
function handleFieldChange(e){if(e.target.id==='fen-prompt-kind'&&Object.hasOwn(FEN_PROMPTS,e.target.value)){fenPromptKind=e.target.value;fenPromptMessage='';render();}if(e.target.id==='turn'){editorTurn=e.target.value;draft.turn=editorTurn;error='';render();}if(e.target.id==='budget'){timeMs=Number(e.target.value);if(thinking){cancelSearch();render();void requestBot();}else render();}}
function handleFieldInput(e){if(e.target.id==='fen'){fenText=e.target.value;fenCopyMessage='';}if(e.target.id==='fen-prompt'){fenPromptDrafts[fenPromptKind]=e.target.value;fenPromptMessage='';document.querySelector('#fen-prompt-status').textContent='';}}
document.querySelector('#app').addEventListener('change',handleFieldChange);
document.querySelector('#app').addEventListener('input',handleFieldInput);
// Browsers only start audio after a gesture; the first press anywhere unlocks it.
for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>sound.unlock(),{capture:true,passive:true});
// Effects measure the board in pixels; a real width change (not a mobile URL bar showing) cancels them.
let viewWidth=window.innerWidth;window.addEventListener('resize',()=>{if(window.innerWidth!==viewWidth){viewWidth=window.innerWidth;motion.clear();}});
window.addEventListener('beforeunload',()=>engine.stop());
deriveOutcome();render();
if(tour.shouldAutoStart())tour.welcome();
