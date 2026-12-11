import OBR, { buildLight, buildWall } from "@owlbear-rodeo/sdk";
import "./style.css";

const ID = "io.shadowforge.dynamic-lighting";
const ROOM_KEY = `${ID}/room-data`;
type Door = { id: string; x1: number; y1: number; x2: number; y2: number; kind: "common" | "secret"; open: boolean };
type Barrier = { id: string; x1: number; y1: number; x2: number; y2: number; blocksVision: boolean; blocksMovement: boolean };
type LightRecord = { id: string; x: number; y: number; radius: number; source: number; falloff: number; color: string; kind: string; flicker: boolean };
type RoomData = { doors: Door[]; barriers: Barrier[]; lights: LightRecord[]; tokenVision: Record<string, number> };
const emptyData = (): RoomData => ({ doors: [], barriers: [], lights: [], tokenVision: {} });
let data: RoomData = emptyData();
let isGM = false;
let syncing = false;

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
<header><div class="brand"><span class="flame">✦</span><div><h1>SHADOWFORGE</h1><small>DYNAMIC LIGHTING · V 0.1.0</small></div></div><span id="role" class="role">Conectando…</span></header>
<nav><button class="tab active" data-tab="lights">Luzes</button><button class="tab" data-tab="doors">Portas</button><button class="tab" data-tab="walls">Paredes</button><button class="tab" data-tab="vision">Visão</button></nav>
<main>
<section id="lights" class="panel active">
 <div class="intro"><h2>Fontes de luz</h2><p>Adicione luzes à cena. Para iluminar um personagem, selecione o token antes de criar a luz.</p></div>
 <label>Tipo de luz<select id="light-kind"><option value="torch">Tocha · tremeluzente</option><option value="candle">Vela</option><option value="lantern">Lanterna</option><option value="lamp">Lâmpada estável</option><option value="magic">Luz mágica</option></select></label>
 <div class="grid2"><label>Alcance <input id="light-radius" type="number" min="10" max="3000" value="360"></label><label>Suavidade <input id="light-source" type="number" min="0" max="200" value="18"></label></div>
 <label>Cor <div class="colorline"><input id="light-color" type="color" value="#ffb45c"><span>Cor da iluminação</span></div></label>
 <label class="check"><input id="light-flicker" type="checkbox" checked> Efeito animado de chama</label>
 <button id="add-light" class="primary">＋ Criar luz no token selecionado</button>
 <button id="add-light-center" class="secondary">Criar luz no centro aproximado da cena</button>
 <div class="note">A luz dinâmica do Owlbear é renderizada localmente por jogador. A configuração compartilhada é sincronizada pela sala.</div>
 <div class="list" id="light-list"></div>
</section>
<section id="doors" class="panel">
 <div class="intro"><h2>Portas e passagens</h2><p>Cadastre a posição da porta em coordenadas do mapa. Portas abertas deixam de projetar sombra.</p></div>
 <label>Tipo<select id="door-kind"><option value="common">Comum · jogadores podem abrir</option><option value="secret">Secreta · somente mestre</option></select></label>
 <div class="grid2"><label>X inicial<input id="door-x1" type="number" value="0"></label><label>Y inicial<input id="door-y1" type="number" value="0"></label><label>X final<input id="door-x2" type="number" value="120"></label><label>Y final<input id="door-y2" type="number" value="0"></label></div>
 <button id="add-door" class="primary">＋ Adicionar porta fechada</button>
 <div id="door-list" class="list"></div>
</section>
<section id="walls" class="panel">
 <div class="intro"><h2>Paredes e obstáculos</h2><p>Configure bloqueio de visão e bloqueio de movimento de forma independente.</p></div>
 <div class="grid2"><label>X inicial<input id="wall-x1" type="number" value="0"></label><label>Y inicial<input id="wall-y1" type="number" value="0"></label><label>X final<input id="wall-x2" type="number" value="160"></label><label>Y final<input id="wall-y2" type="number" value="0"></label></div>
 <label class="check"><input id="blocks-vision" type="checkbox" checked> Bloquear visão</label>
 <label class="check"><input id="blocks-movement" type="checkbox" checked> Bloquear movimento de luzes/tokens</label>
 <button id="add-wall" class="primary">＋ Adicionar barreira</button>
 <div class="list" id="wall-list"></div>
 <div class="note">Grades e janelas: marque “Bloquear visão” e desmarque “Bloquear movimento”. Paredes sólidas: marque ambos.</div>
</section>
<section id="vision" class="panel">
 <div class="intro"><h2>Visão dos tokens</h2><p>Defina o alcance de visão de tokens selecionados. A visão usa a luz primária nativa do Owlbear.</p></div>
 <label>Alcance de visão <input id="vision-radius" type="number" min="0" max="3000" value="600"></label>
 <button id="set-vision" class="primary">Aplicar visão ao token selecionado</button>
 <button id="clear-vision" class="secondary">Remover visão dos tokens selecionados</button>
 <div class="note">Visão no escuro: use alcance maior que zero sem adicionar uma fonte de luz visível. A extensão não altera permissões nem revela áreas que o Owlbear não disponibilize ao jogador.</div>
</section>
<footer><span id="status">Aguardando Owlbear Rodeo…</span><button id="refresh" class="quiet">Atualizar</button></footer>
</main>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (id: string) => Number($<HTMLInputElement>(id).value || 0);
const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value;
const setStatus = (message: string) => { $("status").textContent = message; };
const uid = () => crypto.randomUUID();

document.querySelectorAll<HTMLButtonElement>(".tab").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".tab,.panel").forEach(el => el.classList.remove("active"));
  button.classList.add("active");
  $(button.dataset.tab!).classList.add("active");
}));

async function getSelection(): Promise<any[]> {
  try {
    const ids = await OBR.player.getSelection();
    return ids?.length ? await OBR.scene.items.getItems(ids) : [];
  } catch { return []; }
}
async function canEdit(): Promise<boolean> {
  try {
    const role = await OBR.player.getRole();
    return role === "GM";
  } catch { return isGM; }
}
async function loadRoomData() {
  const meta = await OBR.room.getMetadata();
  const stored = meta[ROOM_KEY] as RoomData | undefined;
  data = stored ? { ...emptyData(), ...stored } : emptyData();
}
async function saveRoomData(allowPlayerDoorAction = false) {
  if (!(await canEdit()) && !allowPlayerDoorAction) { setStatus("Somente o mestre pode alterar a configuração."); return; }
  await OBR.room.setMetadata({ [ROOM_KEY]: data });
  await rebuildLocalGeometry();
  render();
}
async function rebuildLocalGeometry() {
  const old = await OBR.scene.local.getItems(item => item.metadata?.[`${ID}/generated`] === true);
  if (old.length) await OBR.scene.local.deleteItems(old.map(item => item.id));
  const walls = [
    ...data.barriers.filter(w => w.blocksVision).map(w => ({ points: [{x:w.x1,y:w.y1},{x:w.x2,y:w.y2}], blocking: w.blocksMovement })),
    ...data.doors.filter(d => !d.open && (isGM || d.kind !== "secret")).map(d => ({ points: [{x:d.x1,y:d.y1},{x:d.x2,y:d.y2}], blocking: true }))
  ];
  const wallItems = walls.map(w => buildWall().points(w.points).doubleSided(true).blocking(w.blocking).build());
  const lightItems = data.lights.map(l => buildLight()
    .position({x:l.x,y:l.y}).attenuationRadius(l.radius).sourceRadius(l.source)
    .falloff(l.falloff).lightType("PRIMARY").build());
  const generated = [...wallItems, ...lightItems];
  for (const item of generated) item.metadata = { ...item.metadata, [`${ID}/generated`]: true };
  if (generated.length) await OBR.scene.local.addItems(generated);
}
function render() {
  $("role").textContent = isGM ? "MESTRE" : "JOGADOR";
  $("light-list").innerHTML = data.lights.map((l,i) => `<div class="entry"><span class="dot" style="background:${l.color}"></span><span>${escapeHtml(l.kind)} · ${l.radius}px</span>${isGM ? `<button data-del-light="${i}" class="small danger">Remover</button>` : ""}</div>`).join("") || `<p class="empty">Nenhuma luz cadastrada.</p>`;
  $("door-list").innerHTML = data.doors.filter(d => isGM || d.kind === "common").map(d => `<div class="entry"><span>🚪 ${d.kind === "secret" ? "Secreta" : "Comum"} · ${d.open ? "Aberta" : "Fechada"}</span><button data-toggle-door="${d.id}" class="small">${d.open ? "Fechar" : "Abrir"}</button>${isGM ? `<button data-del-door="${d.id}" class="small danger">×</button>` : ""}</div>`).join("") || `<p class="empty">Nenhuma porta cadastrada.</p>`;
  $("wall-list").innerHTML = data.barriers.map((w,i) => `<div class="entry"><span>▰ ${w.blocksVision ? "Visão" : "Livre"} · ${w.blocksMovement ? "Movimento" : "Passagem"}</span>${isGM ? `<button data-del-wall="${i}" class="small danger">Remover</button>` : ""}</div>`).join("") || `<p class="empty">Nenhuma barreira cadastrada.</p>`;
}
function escapeHtml(s: string) { return s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!)); }

$("add-light").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode adicionar luzes.");
  const selected = await getSelection();
  if (!selected.length) return setStatus("Selecione um token no mapa primeiro.");
  const token = selected[0];
  const kind = val("light-kind");
  const preset: Record<string, {color:string; radius:number}> = {
    torch:{color:"#ffb45c",radius:360}, candle:{color:"#ffd98a",radius:110},
    lantern:{color:"#ffca72",radius:480}, lamp:{color:"#fff1c7",radius:520}, magic:{color:"#9cc9ff",radius:420}
  };
  const p = preset[kind];
  data.lights.push({id:uid(),x:token.position.x,y:token.position.y,radius:num("light-radius"),source:num("light-source"),falloff:0.65,color:val("light-color") || p.color,kind,flicker:$("light-flicker").checked});
  await saveRoomData(); setStatus("Luz adicionada à posição do token selecionado.");
});
$("add-light-center").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode adicionar luzes.");
  const selected = await getSelection();
  const p = selected[0]?.position ?? {x:0,y:0};
  const kind = val("light-kind");
  data.lights.push({id:uid(),x:p.x,y:p.y,radius:num("light-radius"),source:num("light-source"),falloff:0.65,color:val("light-color"),kind,flicker:$("light-flicker").checked});
  await saveRoomData(); setStatus("Luz criada. Sem token selecionado, foi usada a origem (0,0).");
});
$("add-door").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode criar portas.");
  data.doors.push({id:uid(),x1:num("door-x1"),y1:num("door-y1"),x2:num("door-x2"),y2:num("door-y2"),kind:val("door-kind") as Door["kind"],open:false});
  await saveRoomData(); setStatus("Porta criada e fechada.");
});
$("add-wall").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode criar barreiras.");
  data.barriers.push({id:uid(),x1:num("wall-x1"),y1:num("wall-y1"),x2:num("wall-x2"),y2:num("wall-y2"),blocksVision:$("blocks-vision").checked,blocksMovement:$("blocks-movement").checked});
  await saveRoomData(); setStatus("Barreira adicionada.");
});
$("set-vision").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode configurar visão.");
  const selected = await getSelection();
  if (!selected.length) return setStatus("Selecione um ou mais tokens.");
  const radius = num("vision-radius");
  for (const token of selected) data.tokenVision[token.id] = radius;
  await saveRoomData();
  setStatus(`Alcance salvo para ${selected.length} token(s).`);
});
$("clear-vision").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode configurar visão.");
  const selected = await getSelection();
  for (const token of selected) delete data.tokenVision[token.id];
  await saveRoomData(); setStatus("Configuração de visão removida.");
});
document.addEventListener("click", async event => {
  const target = event.target as HTMLElement;
  const delLight = target.dataset.delLight;
  const toggleDoor = target.dataset.toggleDoor;
  const delDoor = target.dataset.delDoor;
  const delWall = target.dataset.delWall;
  if (delLight !== undefined && isGM) data.lights.splice(Number(delLight),1);
  if (toggleDoor) {
    const door = data.doors.find(d => d.id === toggleDoor);
    if (door && (isGM || door.kind === "common")) door.open = !door.open;
    else return setStatus("Essa porta só pode ser operada pelo mestre.");
  }
  if (delDoor && isGM) data.doors = data.doors.filter(d => d.id !== delDoor);
  if (delWall !== undefined && isGM) data.barriers.splice(Number(delWall),1);
  if (toggleDoor && !isGM) await saveRoomData(true);
  else if (delLight !== undefined || toggleDoor || delDoor || delWall !== undefined) await saveRoomData();
});
$("refresh").addEventListener("click", async () => { await loadRoomData(); await rebuildLocalGeometry(); render(); setStatus("Dados sincronizados."); });

OBR.onReady(async () => {
  try {
    isGM = await canEdit();
    await loadRoomData();
    await rebuildLocalGeometry();
    render();
    setStatus("Conectado à sala. Configurações sincronizadas.");
    OBR.room.onMetadataChange(async metadata => {
      if (syncing) return;
      const next = metadata[ROOM_KEY] as RoomData | undefined;
      if (next) { data = { ...emptyData(), ...next }; await rebuildLocalGeometry(); render(); }
    });
    OBR.scene.onReadyChange(async ready => {
      if (ready) { await loadRoomData(); await rebuildLocalGeometry(); render(); }
    });
    OBR.player.onChange(async () => { isGM = await canEdit(); render(); });
  } catch (error) {
    console.error(error);
    setStatus("Falha ao iniciar. Abra a extensão dentro de uma sala Owlbear Rodeo.");
  }
});
