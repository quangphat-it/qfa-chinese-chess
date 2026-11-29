import './style.css';
import { INITIAL_FEN, parseFen, toFen, legalMoves, applyMove, inCheck, validatePosition, outcome } from './rules.js';
import { EngineClient } from './engine-client.js';

const names={K:'帥',A:'仕',B:'相',N:'傌',R:'俥',C:'炮',P:'兵',k:'將',a:'士',b:'象',n:'馬',r:'車',c:'砲',p:'卒'};
const pieceNames={K:'Tướng Đỏ',A:'Sĩ Đỏ',B:'Tượng Đỏ',N:'Mã Đỏ',R:'Xe Đỏ',C:'Pháo Đỏ',P:'Tốt Đỏ',k:'Tướng Đen',a:'Sĩ Đen',b:'Tượng Đen',n:'Mã Đen',r:'Xe Đen',c:'Pháo Đen',p:'Tốt Đen'};
const sideName=s=>s==='r'?'Đỏ':'Đen';
const opposite=s=>s==='r'?'b':'r';
const sideOf=p=>p===p.toUpperCase()?'r':'b';
const squareName=i=>String.fromCharCode(97+i%9)+Math.floor(i/9);
const indexOf=s=>(s.charCodeAt(0)-97)+Number(s[1])*9;
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const engine=new EngineClient(),base=import.meta.env?.BASE_URL||'/';
let initialFen=INITIAL_FEN,state=parseFen(initialFen),history=[],player='r',timeMs=500,selected=null,editing=false,editorPiece='R',editorTurn='r',draft=null,flipped=false,requestId=0,thinking=false,error='',errorDetail='',notice='',finished=null,fenError='',fenText=null,fenOpen=false;

const boardSvg=()=>{
 let lines='';
 for(let y=.5;y<10;y++)lines+=`<line x1=".5" y1="${y}" x2="8.5" y2="${y}"/>`;
 for(let x=.5;x<9;x++)lines+=x===.5||x===8.5?`<line x1="${x}" y1=".5" x2="${x}" y2="9.5"/>`:`<line x1="${x}" y1=".5" x2="${x}" y2="4.5"/><line x1="${x}" y1="5.5" x2="${x}" y2="9.5"/>`;
 lines+='<path d="M3.5 .5 5.5 2.5 M5.5 .5 3.5 2.5 M3.5 7.5 5.5 9.5 M5.5 7.5 3.5 9.5"/>';
 for(const [x,y] of [[1,2],[7,2],[1,7],[7,7],[0,3],[2,3],[4,3],[6,3],[8,3],[0,6],[2,6],[4,6],[6,6],[8,6]])for(const dx of [-1,1])if(x+dx>=0&&x+dx<9)for(const dy of [-1,1])lines+=`<path d="M${x+.5+dx*.08} ${y+.5+dy*.23} V${y+.5+dy*.08} H${x+.5+dx*.23}"/>`;
 return `<svg class="board-svg" viewBox="0 0 9 10" aria-hidden="true">${lines}<text class="river-text" x="1.8" y="5.12">楚 河</text><text class="river-text" x="5.65" y="5.12">漢 界</text></svg>`;
};

function cancelSearch(){requestId++;thinking=false;engine.stop();}
function position(){return editing?draft:state;}
function deriveOutcome(){finished=outcome(state);}
function message(){
 if(error)return `<div class="status error" role="alert">${escape(error)}${errorDetail?`<br><span class="hint">Chi tiết kỹ thuật: ${escape(errorDetail)}</span>`:''}${!editing?'<div style="margin-top:8px"><button data-action="retry">Thử lại</button></div>':''}</div>`;
 if(editing)return `<div class="status" role="status">${escape(notice||'Chọn quân ở bảng rồi chọn giao điểm để đặt. Chọn “Xóa quân” để xóa.')}</div>`;
 if(finished)return `<div class="status" role="status"><strong>${sideName(finished.winner)} thắng.</strong> ${finished.reason==='checkmate'?'Chiếu hết.':sideName(state.turn)+' không còn nước hợp lệ (không bị chiếu) nên thua.'}</div>`;
 if(thinking)return `<div class="status" role="status">${inCheck(state,state.turn)?sideName(state.turn)+' đang bị chiếu. ':''}Máy đang tính nước…<br><span class="hint">Bạn vẫn có thể đi lại hoặc bắt đầu ván mới.</span></div>`;
 return `<div class="status" role="status">${notice?escape(notice)+'<br>':''}${inCheck(state,state.turn)?'<strong>Đang bị chiếu.</strong> ':''}${state.turn===player?'Đến lượt bạn. Chọn quân để xem nước hợp lệ.':'Đến lượt máy.'}</div>`;
}
// render() replaces #app, so keyboard focus (and the FEN caret) is carried over to the rebuilt control.
function captureFocus(){
 const el=document.activeElement;if(!el||!document.querySelector('#app').contains(el))return null;
 const key=['square','action','piece','side'].find(k=>el.dataset?.[k]!==undefined),selector=key?`[data-${key}="${el.dataset[key]}"]`:el.id?'#'+el.id:null;
 return selector&&{selector,range:el.id==='fen'?[el.selectionStart,el.selectionEnd,el.scrollTop]:null};
}
function restoreFocus(saved){
 if(!saved)return;const el=[saved.selector,`[data-action="${editing?'edit':'play'}"]`].map(s=>document.querySelector(s)).find(e=>e&&!e.disabled);if(!el)return;
 el.focus({preventScroll:true});if(saved.range&&el.id==='fen')[el.selectionStart,el.selectionEnd,el.scrollTop]=saved.range;
}
function render(){
 const focus=captureFocus(),s=position(),legal=!editing&&selected!==null?legalMoves(state).filter(m=>indexOf(m.slice(0,2))===selected):[];
 const targets=new Set(legal.map(m=>indexOf(m.slice(2,4)))),last=history.at(-1)?.move;
 const squares=Array.from({length:90},(_,j)=>{const rank=flipped?Math.floor(j/9):9-Math.floor(j/9),file=flipped?8-j%9:j%9,i=rank*9+file,p=s.board[i];return `<button class="square${selected===i?' selected':''}${targets.has(i)?' legal':''}${last&&(indexOf(last.slice(0,2))===i||indexOf(last.slice(2))===i)?' last':''}" data-square="${i}" aria-label="${squareName(i)}${p?', '+pieceNames[p]:', trống'}" aria-pressed="${selected===i}" title="${squareName(i)}${p?' · '+pieceNames[p]:''}">${p?`<span class="piece ${sideOf(p)==='r'?'red':''}">${names[p]||p}</span>`:''}</button>`;}).join('');
 const root=parseFen(initialFen),moves=[...(root.turn==='b'?[{move:'…'}]:[]),...history],rows=[];for(let i=0;i<moves.length;i+=2)rows.push(`<li><span>${root.fullmove+i/2}.</span><code>${escape(moves[i].move)}</code><code>${escape(moves[i+1]?.move||'—')}</code></li>`);
 const playerControl=`<label>Bạn cầm bên nào<div class="side-options"><button data-side="r" class="${player==='r'?'active':''}" aria-pressed="${player==='r'}">Đỏ</button><button data-side="b" class="${player==='b'?'active':''}" aria-pressed="${player==='b'}">Đen</button></div></label>`;
 document.querySelector('#app').innerHTML=`<div class="app-shell"><header class="topbar"><div class="brand"><div class="brand-mark" aria-hidden="true">棋</div><div class="brand-name">QFA CHESS<span>Không gian luyện cờ tướng</span></div></div><div class="top-note">Tập trung từng nước · Tiến bộ từng ván</div></header><main class="workspace"><section class="board-section" aria-label="Bàn cờ"><div class="board-top"><div><p class="eyebrow">Luyện tập cá nhân</p><h1>${editing?'Dựng một thế cờ':initialFen===INITIAL_FEN?'Ván cờ của bạn':'Luyện theo thế'}</h1></div><button class="subtle" data-action="flip" title="Đổi góc nhìn bàn cờ">Lật bàn</button></div><div class="player-line"><span class="avatar ${opposite(player)==='r'?'red':''}">${names[opposite(player)==='r'?'K':'k']}</span><div class="player-copy">Máy · ${sideName(opposite(player))}<small>${escape(engine.label || 'Engine cờ tướng')} · ${String(timeMs/1000).replace('.',',')} giây / nước</small></div>${!editing&&state.turn!==player&&!finished?'<span class="turn-chip">'+(thinking?'Đang tính':'Đến lượt')+'</span>':''}</div><div class="board-frame"><div class="board-inner">${boardSvg()}<div class="squares" role="group" aria-label="Các giao điểm bàn cờ">${squares}</div><div class="file-labels">${Array.from({length:9},(_,i)=>`<span>${String.fromCharCode(97+(flipped?8-i:i))}</span>`).join('')}</div><div class="rank-labels">${Array.from({length:10},(_,i)=>`<span>${flipped?i:9-i}</span>`).join('')}</div></div></div><div class="player-line"><span class="avatar ${player==='r'?'red':''}">${names[player==='r'?'K':'k']}</span><div class="player-copy">Bạn · ${sideName(player)}<small>${editing?'Chế độ xếp thế':'Chọn quân, rồi chọn điểm đến'}</small></div>${!editing&&state.turn===player&&!finished?'<span class="turn-chip">Đến lượt bạn</span>':''}</div><p class="board-caption">${editing?'Tọa độ cố định: a–i từ trái sang phải phía Đỏ, hàng 0–9 từ Đỏ lên Đen.':'Không còn nước hợp lệ là thua, kể cả khi không bị chiếu. Đi lại bất cứ lúc nào để thử cách chơi khác.'}</p></section><aside class="sidebar"><section class="panel"><div class="tabs" aria-label="Chế độ"><button data-action="play" class="${!editing?'active':''}">Đấu với máy</button><button data-action="edit" class="${editing?'active':''}">Luyện theo thế</button></div>${editing?`<h2>Xếp thế của bạn</h2><div class="palette" aria-label="Chọn quân cần đặt">${Object.keys(names).map(p=>`<button data-piece="${p}" class="${editorPiece===p?'active':''}" aria-label="Đặt ${pieceNames[p]}" aria-pressed="${editorPiece===p}"><span class="piece ${sideOf(p)==='r'?'red':''}">${names[p]}</span></button>`).join('')}</div><div class="editor-tools"><button data-action="erase" class="${editorPiece===null?'primary':''}">Xóa quân</button><button data-action="clear">Xóa bàn</button><button data-action="standard">Thế khai cuộc</button></div><div class="field-stack"><label>Bên đến lượt đi trước<select id="turn"><option value="r" ${editorTurn==='r'?'selected':''}>Đỏ</option><option value="b" ${editorTurn==='b'?'selected':''}>Đen</option></select></label>${playerControl}</div><div class="controls"><button class="primary wide" data-action="start-practice">Bắt đầu luyện thế</button><button class="wide subtle" data-action="cancel-edit">Quay lại ván đang chơi</button></div>`:`<div class="field-stack">${playerControl}<label>Thời gian máy tính mỗi nước<select id="budget">${[[200,'Nhanh · 0,2 giây'],[500,'Vừa · 0,5 giây'],[1500,'Sâu hơn · 1,5 giây'],[3000,'Chậm · 3 giây']].map(([v,t])=>`<option value="${v}" ${timeMs===v?'selected':''}>${t}</option>`).join('')}</select></label></div><p class="hint">Sức chơi phụ thuộc thiết bị và thời gian tính. Không quy đổi Elo, không cam kết trình độ.</p><div class="controls"><button class="primary wide" data-action="new">Ván mới</button><button data-action="undo" ${history.length?'':'disabled'}>Đi lại</button><button data-action="reset" ${history.length?'':'disabled'}>Về thế đầu</button></div>`}${message()}<details class="fen-box" ${fenOpen?'open':''}><summary id="fen-toggle">Nhập / xuất thế FEN</summary><textarea id="fen" aria-label="Chuỗi FEN" spellcheck="false">${escape(fenText ?? toFen(s))}</textarea>${fenError?`<p class="hint" role="alert">${escape(fenError)}</p>`:''}<div class="fen-actions"><button data-action="import">Nạp vào bàn xếp thế</button><button data-action="copy">Sao chép</button></div></details></section><section class="panel history-panel"><div class="panel-heading"><h2>Lịch sử nước đi</h2><span>${history.length} nước</span></div>${history.length?`<ol class="history" aria-label="Lịch sử UCCI">${rows.join('')}</ol>`:'<p class="empty-history">Mỗi nước đi là một lựa chọn.<br>Bắt đầu ván cờ của bạn.</p>'}<div class="history-foot">Tọa độ UCCI · Ví dụ: h2e2</div></section></aside></main><footer class="footer"><span>QFA · Cờ tướng luyện tập</span><span>Không dùng LLM · <a href="${base}engine/Copying.txt" target="_blank" rel="noopener">Giấy phép engine GPL</a> · <a href="${base}engine/SOURCE.md" target="_blank" rel="noopener">Mã nguồn engine</a></span></footer></div>`;
 const list=document.querySelector('.history');if(list)list.scrollTop=list.scrollHeight;
 restoreFocus(focus);
}

async function requestBot(){
 deriveOutcome();if(editing||finished||state.turn===player||thinking)return;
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
function commitMove(move){const before=toFen(state);state=applyMove(state,move);history.push({before,move});selected=null;notice='';deriveOutcome();}
function start(fen){fenError='';fenText=null;cancelSearch();initialFen=fen;state=parseFen(fen);history=[];selected=null;editing=false;error='';notice='';deriveOutcome();render();void requestBot();}
function editCurrent(){cancelSearch();draft=parseFen(toFen(state));editorTurn=draft.turn;editing=true;selected=null;error='';notice='';render();}
function chooseSquare(i){
 if(editing){fenError='';fenText=null;draft.board[i]=editorPiece||null;error='';notice='';render();return;}
 if(thinking||finished||state.turn!==player)return;
 if(selected!==null){const move=squareName(selected)+squareName(i);if(legalMoves(state).includes(move)){commitMove(move);render();void requestBot();return;}}
 const p=state.board[i];selected=p&&sideOf(p)===player?(selected===i?null:i):null;render();
}
async function handleAction(action){
 switch(action){
 case 'flip':flipped=!flipped;render();break;
 case 'new':start(INITIAL_FEN);break;
 case 'reset':start(initialFen);break;
 case 'undo':{
  if(!history.length)break;cancelSearch();let entry=history.pop();state=parseFen(entry.before);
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
 case 'import':{
  const raw=document.querySelector('#fen').value,fen=raw.trim();try{const imported=parseFen(fen);fenError='';fenText=null;cancelSearch();draft=imported;editorTurn=imported.turn;editing=true;selected=null;error='';notice='Đã nạp FEN. Kiểm tra thế rồi bấm Bắt đầu luyện thế.';}catch(e){fenError='FEN không hợp lệ: '+e.message;fenText=raw;fenOpen=true;}render();break;
 }
 case 'copy':{
  const text=document.querySelector('#fen');try{await navigator.clipboard.writeText(text.value);notice='Đã sao chép FEN.';render();}catch{text.focus();text.select();}break;
 }
 }
}
document.querySelector('#app').addEventListener('click',e=>{
 const cell=e.target.closest('[data-square]');if(cell){chooseSquare(Number(cell.dataset.square));return;}
 const piece=e.target.closest('[data-piece]');if(piece){editorPiece=piece.dataset.piece;render();return;}
 const side=e.target.closest('[data-side]');if(side){cancelSearch();player=side.dataset.side;selected=null;error='';render();if(!editing)void requestBot();return;}
 const button=e.target.closest('[data-action]');if(button&&!button.disabled)void handleAction(button.dataset.action);
});
document.querySelector('#app').addEventListener('change',e=>{if(e.target.id==='turn'){editorTurn=e.target.value;draft.turn=editorTurn;error='';render();}if(e.target.id==='budget'){timeMs=Number(e.target.value);if(thinking){cancelSearch();render();void requestBot();}else render();}});
document.querySelector('#app').addEventListener('input',e=>{if(e.target.id==='fen')fenText=e.target.value;});
document.querySelector('#app').addEventListener('toggle',e=>{if(e.target.classList?.contains('fen-box'))fenOpen=e.target.open;},true);
window.addEventListener('beforeunload',()=>engine.stop());
deriveOutcome();render();
