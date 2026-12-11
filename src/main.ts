import OBR, { buildLight, buildLine, buildWall, type ToolEvent, type ToolMode } from "@owlbear-rodeo/sdk";
import "./style.css";
import { AuthorizationError, createRoomDataSync, isCommonDoorToggleOnly } from "./sync.js";
import { syncPlayerTokenVision } from "./vision.js";

const ID = "io.shadowforge.dynamic-lighting";
const ROOM_KEY = `${ID}/room-data`;
const MODE_IDS = { wall: `${ID}/draw-wall`, door: `${ID}/draw-door`, light: `${ID}/place-light` } as const;
// Resolve the shipped public icon relative to this page (works with GitHub Pages subpaths).
const MODE_ICON = (name: string) => new URL(`./${name}.svg`, window.location.href).toString();
type Door = { id: string; x1: number; y1: number; x2: number; y2: number; kind: "common" | "secret"; open: boolean };
type Barrier = { id: string; x1: number; y1: number; x2: number; y2: number; blocksVision: boolean; blocksMovement: boolean };
type LightRecord = { id: string; x: number; y: number; radius: number; source: number; falloff: number; color: string; kind: string; flicker: boolean; attachedTo?: string };
type RoomData = { doors: Door[]; barriers: Barrier[]; lights: LightRecord[]; tokenVision: Record<string, number> } & Record<string, unknown>;
const emptyData = (): RoomData => ({ doors: [], barriers: [], lights: [], tokenVision: {} });
let data: RoomData = emptyData();
let persistedData: RoomData = emptyData();
let isGM = false;
let sceneReady = false;
let saveQueue: Promise<void> = Promise.resolve();
let pendingSaveCount = 0;
let lastSaveFailed = false;
let geometryApplied = false;
let rebuildQueue: Promise<void> = Promise.resolve();
let modesReady = false;
let wallDragStart: { x: number; y: number } | null = null;
let doorDragStart: { x: number; y: number } | null = null;
let previewLineId: string | null = null;
let previewLineQueue: Promise<void> = Promise.resolve();
let previewLineFrame = 0;
let previewLineLatest: { id: string; start: { x: number; y: number }; end: { x: number; y: number } } | null = null;

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
<header><div class="brand"><span class="flame">✦</span><div><h1>SHADOWFORGE</h1><small>DYNAMIC LIGHTING · V 0.1.0</small></div></div><span id="role" class="role">Conectando…</span></header>
<nav role="tablist" aria-label="Ferramentas ShadowForge"><button class="tab active" role="tab" aria-selected="true" aria-controls="lights" id="tab-lights" data-tab="lights">Luzes</button><button class="tab" role="tab" aria-selected="false" aria-controls="doors" id="tab-doors" data-tab="doors">Portas</button><button class="tab" role="tab" aria-selected="false" aria-controls="walls" id="tab-walls" data-tab="walls">Paredes</button><button class="tab" role="tab" aria-selected="false" aria-controls="vision" id="tab-vision" data-tab="vision">Visão</button></nav>
<main>
<section id="lights" role="tabpanel" aria-labelledby="tab-lights" class="panel active">
 <div class="intro"><h2>Fontes de luz</h2><p>Crie luzes anexadas ao token selecionado; o SDK mantém a luz junto ao token.</p></div>
 <label>Tipo (rótulo)<select id="light-kind"><option value="torch">Tocha</option><option value="candle">Vela</option><option value="lantern">Lanterna</option><option value="lamp">Lâmpada</option><option value="magic">Luz mágica</option></select></label>
 <div class="grid2"><label>Alcance <input id="light-radius" type="number" min="10" max="3000" value="360"></label><label>Suavidade <input id="light-source" type="number" min="0" max="200" value="18"></label></div>
 <label>Cor de referência (não aplicada) <div class="colorline"><input id="light-color" type="color" value="#ffb45c"><span>Cor apenas registrada</span></div></label>
 <label class="check"><input id="light-flicker" type="checkbox" checked> Tremulação (não implementada; apenas registrada)</label>
 <button id="add-light" class="primary">＋ Anexar luz ao token selecionado</button>
 <button id="add-light-center" class="secondary">Anexar ao token; sem seleção, criar luz fixa em (0,0)</button>
 <button id="draw-light" class="secondary">＋ Colocar luz no mapa</button>
 <p class="note">Use “Colocar luz no mapa” e toque no ponto desejado. O botão ativa o modo na ferramenta atual; não é preciso procurar um ícone de ação separado.</p>
 <div class="note">Limitações: cor e tremulação são apenas registradas; sem token selecionado, a luz fica fixa em (0,0). Visão local é apenas cosmética: depende da névoa dinâmica da sala e não protege mapa ou dados. Luzes PRIMARY ambientais também podem revelar áreas; barreiras são locais a cada instância. Metadados não são privados.</div>
 <div class="list" id="light-list"></div>
</section>
<section id="doors" role="tabpanel" aria-labelledby="tab-doors" class="panel">
 <div class="intro"><h2>Portas e passagens</h2><p>Portas fechadas, inclusive as marcadas como secretas, geram uma barreira de visão em cada instância aberta da extensão.</p></div>
 <label>Tipo<select id="door-kind"><option value="common">Comum · jogadores podem abrir</option><option value="secret">Secreta · mestre pode operar</option></select></label>
 <div class="grid2"><label>X inicial<input id="door-x1" type="number" value="0"></label><label>Y inicial<input id="door-y1" type="number" value="0"></label><label>X final<input id="door-x2" type="number" value="120"></label><label>Y final<input id="door-y2" type="number" value="0"></label></div>
 <button id="add-door" class="primary">＋ Adicionar porta fechada</button>
 <button id="draw-door" class="secondary">＋ Desenhar porta no mapa</button>
 <div id="door-list" class="list"></div>
 <div class="note">“Secreta” é somente um rótulo e uma restrição de operação; não esconde os dados da porta. O bloqueio é local à extensão aberta e não é uma medida de privacidade ou segurança.</div>
</section>
<section id="walls" role="tabpanel" aria-labelledby="tab-walls" class="panel">
 <div class="intro"><h2>Paredes e obstáculos</h2><p>Configure o bloqueio de movimento em paredes que bloqueiam visão.</p></div>
 <div class="grid2"><label>X inicial<input id="wall-x1" type="number" value="0"></label><label>Y inicial<input id="wall-y1" type="number" value="0"></label><label>X final<input id="wall-x2" type="number" value="160"></label><label>Y final<input id="wall-y2" type="number" value="0"></label></div>
 <label class="check"><input id="blocks-vision" type="checkbox" checked> Bloquear visão</label>
 <label class="check"><input id="blocks-movement" type="checkbox" checked> Bloquear movimento (campo do Owlbear)</label>
 <button id="add-wall" class="primary">＋ Adicionar barreira</button>
 <button id="draw-wall" class="secondary">＋ Desenhar parede no mapa</button>
 <div class="list" id="wall-list"></div>
 <div class="note">O SDK do Owlbear aplica paredes com o campo blocking; não há parede só de movimento neste modo. Barreiras são locais e exigem a extensão aberta em cada instância.</div>
</section>
<section id="vision" role="tabpanel" aria-labelledby="tab-vision" class="panel">
 <div class="intro"><h2>Visão dos tokens</h2><p>O mestre configura os alcances nos metadados da sala; jogadores recebem uma sobreposição de luz local nos próprios tokens elegíveis.</p></div>
 <label>Alcance a registrar (0–3000 px) <input id="vision-radius" type="number" min="0" max="3000" value="600"></label>
 <button id="set-vision" class="primary">Registrar alcance dos tokens selecionados</button>
 <button id="clear-vision" class="secondary">Remover registro dos tokens selecionados</button>
 <div class="note">Somente o mestre configura os alcances. O efeito é cosmético, não é privacidade nem controle de acesso: não oculta mapa, itens ou metadados e pode não funcionar sem fog dinâmico configurado. Cada jogador só recebe luz em tokens CHARACTER que ele próprio criou; tokens criados pelo mestre não recebem essa luz automaticamente. Outras luzes PRIMARY, inclusive ambientais, também podem revelar áreas. Valide fog e permissões da sala no Owlbear.</div>
</section>
<footer><span id="status" role="status" aria-live="polite">Aguardando Owlbear Rodeo…</span><button id="refresh" class="quiet">Atualizar</button></footer>
</main>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (id: string) => Number($<HTMLInputElement>(id).value || 0);
const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value;
const setStatus = (message: string) => { $("status").textContent = message; };
function setSavedStatus(message: string) {
  if (lastSaveFailed) return;
  if (!sceneReady) setStatus("Dados salvos; aguardando cena pronta para aplicar a geometria local.");
  else if (!geometryApplied) setStatus("Dados salvos, mas a geometria local não foi atualizada. Tente Atualizar.");
  else setStatus(message);
}
const uid = () => crypto.randomUUID();
const roomSync = createRoomDataSync<RoomData>({
  key: ROOM_KEY,
  getMetadata: () => OBR.room.getMetadata(),
  setMetadata: update => OBR.room.setMetadata(update),
  // GM edits are unrestricted; players can only toggle existing common doors.
  // This is a cooperative policy check, not an atomic compare-and-swap.
  authorize: async (latest, merged) => (await canEdit()) || isCommonDoorToggleOnly(latest, merged)
});

function normalizeRoomData(stored: unknown): RoomData {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return emptyData();
  const value = stored as Partial<RoomData> & Record<string, unknown>;
  return {
    ...emptyData(), ...value,
    doors: Array.isArray(value.doors) ? value.doors : [],
    barriers: Array.isArray(value.barriers) ? value.barriers : [],
    lights: Array.isArray(value.lights) ? value.lights : [],
    tokenVision: value.tokenVision && typeof value.tokenVision === "object" && !Array.isArray(value.tokenVision) ? value.tokenVision : {}
  } as RoomData;
}
function sameRoomData(a: RoomData, b: RoomData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
async function syncTokenVision() {
  if (!sceneReady) return;
  try { await syncPlayerTokenVision(data.tokenVision); }
  catch (error) { console.error("Falha ao sincronizar visão local dos tokens", error); }
}

function validPoint(point: { x: number; y: number }): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Math.abs(point.x) <= 10_000_000 && Math.abs(point.y) <= 10_000_000;
}
function segmentLength(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
function readLightSettings() {
  const radius = num("light-radius");
  const source = num("light-source");
  if (!Number.isFinite(radius) || radius < 10 || radius > 3000 || !Number.isFinite(source) || source < 0 || source > 200) {
    setStatus("Alcance deve ser 10–3000 e suavidade 0–200.");
    return null;
  }
  return {
    radius, source, falloff: 0.65, color: val("light-color") || "#ffb45c",
    kind: val("light-kind"), flicker: $<HTMLInputElement>("light-flicker").checked
  };
}
async function saveNewDrawing(rollback: () => void) {
  const saved = await saveRoomData();
  if (!saved) {
    rollback();
    render();
  }
}
async function placeLightAt(point: { x: number; y: number }) {
  if (!(await canEdit())) { setStatus("Somente o mestre pode colocar luzes."); return; }
  if (!validPoint(point)) { setStatus("Posição inválida; nada foi salvo."); return; }
  const settings = readLightSettings();
  if (!settings) return;
  const light: LightRecord = { id: uid(), x: point.x, y: point.y, ...settings };
  data.lights.push(light);
  await saveNewDrawing(() => { data.lights = data.lights.filter(item => item.id !== light.id); });
  setSavedStatus("Luz fixa colocada no mapa; cor e tremulação não são aplicadas.");
}
async function saveDrawnSegment(kind: "wall" | "door", start: { x: number; y: number }, end: { x: number; y: number }) {
  if (!(await canEdit())) { setStatus("Somente o mestre pode desenhar paredes e portas."); return; }
  if (!validPoint(start) || !validPoint(end)) { setStatus("Coordenadas inválidas; nada foi salvo."); return; }
  if (segmentLength(start, end) < 8) { setStatus("Traço curto demais (mínimo 8 px); nada foi salvo."); return; }
  if (kind === "wall") {
    const blocksVision = $<HTMLInputElement>("blocks-vision").checked;
    const blocksMovement = $<HTMLInputElement>("blocks-movement").checked;
    if (!blocksVision) {
      setStatus(blocksMovement
        ? "Owlbear não oferece parede só de movimento neste modo; marque ‘Bloquear visão’ também."
        : "Ative pelo menos um bloqueio para criar a parede.");
      return;
    }
    const barrier: Barrier = {
      id: uid(), x1: start.x, y1: start.y, x2: end.x, y2: end.y,
      blocksVision, blocksMovement
    };
    data.barriers.push(barrier);
    await saveNewDrawing(() => { data.barriers = data.barriers.filter(item => item.id !== barrier.id); });
    setSavedStatus("Parede desenhada e registrada; geometria continua local à extensão aberta.");
  } else {
    const door: Door = {
      id: uid(), x1: start.x, y1: start.y, x2: end.x, y2: end.y,
      kind: val("door-kind") as Door["kind"], open: false
    };
    data.doors.push(door);
    await saveNewDrawing(() => { data.doors = data.doors.filter(item => item.id !== door.id); });
    setSavedStatus("Porta desenhada e criada fechada; geometria continua local à extensão aberta.");
  }
}
function segmentMode(id: string, label: string, getStart: () => { x: number; y: number } | null,
  setStart: (point: { x: number; y: number } | null) => void, kind: "wall" | "door"): ToolMode {
  const commit = (event: ToolEvent) => {
    const start = getStart();
    setStart(null);
    if (!start) return;
    void clearDrawingPreview().then(() => saveDrawnSegment(kind, start, event.pointerPosition)).catch(error => {
      console.error(`Falha ao salvar ${kind} desenhada`, error);
      setStatus("Falha ao salvar o traço. Tente novamente.");
    });
  };
  return {
    id, icons: [{ icon: MODE_ICON(kind), label }], disabled: { roles: ["PLAYER"] },
    onToolDragStart: (_context, event) => {
      void clearDrawingPreview();
      if (validPoint(event.pointerPosition)) {
        setStart({ ...event.pointerPosition });
        setStatus(`Arraste para definir o comprimento da ${kind === "wall" ? "parede" : "porta"}; solte para confirmar.`);
        showDrawingPreview(kind, event.pointerPosition, event.pointerPosition);
      } else setStart(null);
    },
    onToolDragMove: (_context, event) => {
      const start = getStart();
      if (start && validPoint(event.pointerPosition)) {
        showDrawingPreview(kind, start, event.pointerPosition);
        setStatus(`Prévia ${kind === "wall" ? "parede" : "porta"}: ${Math.round(segmentLength(start, event.pointerPosition))} px. Solte para confirmar.`);
      }
    },
    onToolDragEnd: (_context, event) => commit(event),
    onToolDragCancel: () => { setStart(null); void clearDrawingPreview(); setStatus("Traço cancelado; nada foi salvo."); },
    onDeactivate: () => { setStart(null); void clearDrawingPreview(); }
  };
}
function showDrawingPreview(kind: "wall" | "door", start: { x: number; y: number }, end: { x: number; y: number }) {
  if (!sceneReady || !validPoint(start) || !validPoint(end)) return;
  if (!previewLineId) {
    previewLineId = uid();
    const id = previewLineId;
    previewLineQueue = previewLineQueue.then(async () => {
      if (!sceneReady || previewLineId !== id) return;
      const line = buildLine().startPosition(start).endPosition(end)
        .strokeColor(kind === "wall" ? "#f0ad68" : "#91c9ff").strokeOpacity(0.9)
        .strokeWidth(5).strokeDash([10, 6]).build();
      line.metadata = { ...line.metadata, [`${ID}/preview`]: true };
      await OBR.scene.local.addItems([line]);
    }).catch(error => { console.warn("Prévia de desenho indisponível", error); });
  } else {
    previewLineLatest = { id: previewLineId, start, end };
    if (!previewLineFrame) previewLineFrame = requestAnimationFrame(() => {
      previewLineFrame = 0;
      const latest = previewLineLatest;
      if (!latest) return;
      previewLineQueue = previewLineQueue.then(async () => {
        if (previewLineId !== latest.id) return;
        const lines = await OBR.scene.local.getItems(item => item.metadata?.[`${ID}/preview`] === true);
        if (!lines.length) return;
        await OBR.scene.local.updateItems(lines as any, draft => {
          const item = draft[0] as any;
          item.startPosition = latest.start;
          item.endPosition = latest.end;
        }, true);
      }).catch(error => { console.warn("Não foi possível mover a prévia", error); });
    });
  }
}
async function clearDrawingPreview() {
  if (previewLineFrame) cancelAnimationFrame(previewLineFrame);
  previewLineFrame = 0;
  previewLineLatest = null;
  previewLineId = null;
  previewLineQueue = previewLineQueue.then(async () => {
    const found = await OBR.scene.local.getItems(item => item.metadata?.[`${ID}/preview`] === true);
    if (found.length) await OBR.scene.local.deleteItems(found.map(item => item.id));
  }).catch(error => { console.warn("Não foi possível remover a prévia de desenho", error); });
  await previewLineQueue;
}
async function registerDrawingModes() {
  const wallMode = segmentMode(MODE_IDS.wall, "Desenhar parede", () => wallDragStart, point => { wallDragStart = point; }, "wall");
  const doorMode = segmentMode(MODE_IDS.door, "Desenhar porta", () => doorDragStart, point => { doorDragStart = point; }, "door");
  const lightMode: ToolMode = {
    id: MODE_IDS.light, icons: [{ icon: MODE_ICON("light"), label: "Colocar luz" }], disabled: { roles: ["PLAYER"] },
    onToolClick: (_context, event) => {
      void placeLightAt(event.pointerPosition).catch(error => {
        console.error("Falha ao colocar luz pelo mapa", error);
        setStatus("Falha ao salvar a luz. Tente novamente.");
      });
    }
  };
  await Promise.all([OBR.tool.createMode(wallMode), OBR.tool.createMode(doorMode), OBR.tool.createMode(lightMode)]);
  modesReady = true;
}
async function activateDrawingMode(mode: keyof typeof MODE_IDS) {
  if (!(await canEdit())) { setStatus("Somente o mestre pode usar os modos de desenho."); return; }
  if (!modesReady) { setStatus("Os modos de desenho ainda estão inicializando."); return; }
  try {
    // Activate from the panel on Owlbear's current tool; the user need not find a separate mode icon.
    const activeToolId = await OBR.tool.getActiveTool();
    await OBR.tool.activateMode(activeToolId, MODE_IDS[mode]);
    const activeMode = await OBR.tool.getActiveToolMode();
    if (activeMode !== MODE_IDS[mode]) throw new Error(`Modo não confirmado pelo Owlbear: ${activeMode ?? "nenhum"}`);
    setStatus(`Modo ${mode === "wall" ? "parede" : mode === "door" ? "porta" : "luz"} ativado. Use o mapa; para paredes e portas, arraste e solte.`);
  } catch (error) {
    console.error("Não foi possível ativar o modo de desenho", error);
    setStatus("O Owlbear não confirmou o modo. Tente novamente ou use os campos de coordenadas.");
  }
}

$("draw-wall").addEventListener("click", () => { void activateDrawingMode("wall"); });
$("draw-door").addEventListener("click", () => { void activateDrawingMode("door"); });
$("draw-light").addEventListener("click", () => { void activateDrawingMode("light"); });

document.querySelectorAll<HTMLButtonElement>(".tab").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".tab,.panel").forEach(el => el.classList.remove("active"));
  document.querySelectorAll<HTMLButtonElement>(".tab").forEach(tab => tab.setAttribute("aria-selected", String(tab === button)));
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
  } catch { return false; }
}
async function loadRoomData() {
  const meta = await OBR.room.getMetadata();
  data = normalizeRoomData(meta[ROOM_KEY]);
  persistedData = structuredClone(data);
}
async function saveRoomData(allowPlayerDoorAction = false): Promise<boolean> {
  const proposed = structuredClone(data);
  if (!(await canEdit()) && !allowPlayerDoorAction) {
    lastSaveFailed = true;
    if (sameRoomData(data, proposed)) data = structuredClone(persistedData);
    setStatus("Somente o mestre pode alterar a configuração.");
    render();
    return false;
  }

  pendingSaveCount++;
  const operation = saveQueue.then(async () => {
    lastSaveFailed = false;
    try {
      // The module serializes this instance's writes and rebases each proposal on the
      // last observed state. Owlbear metadata has no CAS, so this cannot eliminate races.
      const result = await roomSync.save(structuredClone(persistedData), proposed);
      persistedData = normalizeRoomData(result.data);
      if (sameRoomData(data, proposed)) data = structuredClone(persistedData);
      if (!result.verified) {
        lastSaveFailed = true;
        setStatus("A gravação não foi confirmada; pode haver outra alteração simultânea. Confira os dados e tente Atualizar.");
      } else if (result.conflicts.length) {
        setStatus("Dados salvos com alterações simultâneas; sua edição prevaleceu nos campos conflitantes.");
      }
      await rebuildLocalGeometry();
      await syncTokenVision();
      render();
      return result.verified;
    } catch (error) {
      console.error("Falha ao salvar metadados da sala", error);
      try {
        const metadata = await OBR.room.getMetadata();
        persistedData = normalizeRoomData(metadata[ROOM_KEY]);
        if (sameRoomData(data, proposed)) data = structuredClone(persistedData);
      } catch (readError) { console.error("Falha ao recarregar metadados após erro", readError); }
      lastSaveFailed = true;
      setStatus(error instanceof AuthorizationError
        ? "Alteração bloqueada: somente o mestre configura a sala; jogadores podem apenas abrir/fechar portas comuns."
        : "Falha ao salvar a sala. Confira a conexão e tente novamente.");
      await rebuildLocalGeometry();
      await syncTokenVision();
      render();
      return false;
    } finally {
      pendingSaveCount--;
    }
  });
  saveQueue = operation.then(() => undefined, () => undefined);
  return operation;
}
function rebuildLocalGeometry(): Promise<void> {
  const operation = rebuildQueue.then(async () => {
    if (!sceneReady) { geometryApplied = false; return; }
    const old = await OBR.scene.local.getItems(item => item.metadata?.[`${ID}/generated`] === true);
    const walls = [
      ...data.barriers.filter(w => w.blocksVision).map(w => ({ points: [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }], blocking: w.blocksMovement })),
      // Secret doors are deliberately included: every closed door must block vision.
      ...data.doors.filter(d => !d.open).map(d => ({ points: [{ x: d.x1, y: d.y1 }, { x: d.x2, y: d.y2 }], blocking: true }))
    ];
    const wallItems = walls.map(w => buildWall().points(w.points).doubleSided(true).blocking(w.blocking).build());
    const attachedIds = [...new Set(data.lights.flatMap(light => light.attachedTo ? [light.attachedTo] : []))];
    const attachedPositions = new Map<string, { x: number; y: number }>();
    if (attachedIds.length) {
      try {
        const parents = await OBR.scene.items.getItems(attachedIds);
        for (const parent of parents) attachedPositions.set(parent.id, parent.position);
      } catch (error) {
        console.warn("Não foi possível atualizar a posição de todos os tokens anexados", error);
      }
    }
    const lightItems = data.lights.map(l => {
      const parentPosition = l.attachedTo ? attachedPositions.get(l.attachedTo) : undefined;
      const builder = buildLight()
        .position(parentPosition ?? { x: l.x, y: l.y }).attenuationRadius(l.radius).sourceRadius(l.source)
        .falloff(l.falloff).lightType("PRIMARY");
      if (l.attachedTo && parentPosition) builder.attachedTo(l.attachedTo);
      return builder.build();
    });
    const generated = [...wallItems, ...lightItems];
    for (const item of generated) item.metadata = { ...item.metadata, [`${ID}/generated`]: true };

    // Serialize replacement and preserve the current geometry if adding replacements fails.
    if (generated.length) await OBR.scene.local.addItems(generated);
    try {
      if (old.length) await OBR.scene.local.deleteItems(old.map(item => item.id));
      geometryApplied = true;
    } catch (error) {
      if (generated.length) {
        try { await OBR.scene.local.deleteItems(generated.map(item => item.id)); }
        catch (cleanupError) { console.error("Falha ao limpar geometria temporária", cleanupError); }
      }
      throw error;
    }
  });
  rebuildQueue = operation.catch(error => {
    geometryApplied = false;
    console.error("Falha ao reconstruir geometria local", error);
    setStatus(sceneReady ? "Falha ao atualizar a geometria local. Tente Atualizar." : "Aguardando cena pronta para aplicar a geometria.");
  });
  return rebuildQueue;
}
function render() {
  $("role").textContent = isGM ? "MESTRE" : "JOGADOR";
  $("light-list").innerHTML = data.lights.map((l, i) => `<div class="entry"><span class="dot" title="Cor registrada; efeito não aplicado" style="background:${escapeHtml(l.color)}"></span><span>${escapeHtml(l.kind)} · ${l.radius}px · ${l.attachedTo ? "anexada ao token" : "posição fixa"}</span>${isGM ? `<button data-del-light="${i}" class="small danger">Remover</button>` : ""}</div>`).join("") || `<p class="empty">Nenhuma luz cadastrada.</p>`;
  $("door-list").innerHTML = data.doors.map(d => `<div class="entry"><span>🚪 ${d.kind === "secret" ? "Secreta (rótulo)" : "Comum"} · ${d.open ? "Aberta" : "Fechada"}</span>${isGM || d.kind === "common" ? `<button data-toggle-door="${d.id}" class="small">${d.open ? "Fechar" : "Abrir"}</button>` : ""}${isGM ? `<button data-del-door="${d.id}" class="small danger">×</button>` : ""}</div>`).join("") || `<p class="empty">Nenhuma porta cadastrada.</p>`;
  $("wall-list").innerHTML = data.barriers.map((w, i) => `<div class="entry"><span>▰ ${w.blocksVision ? "Visão" : "Livre"} · ${w.blocksMovement ? "Movimento" : "Passagem"}</span>${isGM ? `<button data-del-wall="${i}" class="small danger">Remover</button>` : ""}</div>`).join("") || `<p class="empty">Nenhuma barreira cadastrada.</p>`;
}
function escapeHtml(s: string) { return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)); }

$("add-light").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode adicionar luzes.");
  const selected = await getSelection();
  if (!selected.length) return setStatus("Selecione um token no mapa primeiro.");
  const token = selected[0];
  const kind = val("light-kind");
  const preset: Record<string, { color: string; radius: number }> = {
    torch: { color: "#ffb45c", radius: 360 }, candle: { color: "#ffd98a", radius: 110 },
    lantern: { color: "#ffca72", radius: 480 }, lamp: { color: "#fff1c7", radius: 520 }, magic: { color: "#9cc9ff", radius: 420 }
  };
  const p = preset[kind] ?? preset.torch;
  data.lights.push({ id: uid(), x: token.position.x, y: token.position.y, radius: num("light-radius"), source: num("light-source"), falloff: 0.65, color: val("light-color") || p.color, kind, flicker: $<HTMLInputElement>("light-flicker").checked, attachedTo: token.id });
  await saveRoomData();
  setSavedStatus("Luz anexada à posição do token. Cor e tremulação não são aplicadas.");
});
$("add-light-center").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode adicionar luzes.");
  const selected = await getSelection();
  const position = selected[0]?.position ?? { x: 0, y: 0 };
  const kind = val("light-kind");
  const preset: Record<string, { color: string; radius: number }> = {
    torch: { color: "#ffb45c", radius: 360 }, candle: { color: "#ffd98a", radius: 110 },
    lantern: { color: "#ffca72", radius: 480 }, lamp: { color: "#fff1c7", radius: 520 }, magic: { color: "#9cc9ff", radius: 420 }
  };
  const p = preset[kind] ?? preset.torch;
  data.lights.push({ id: uid(), x: position.x, y: position.y, radius: num("light-radius"), source: num("light-source"), falloff: 0.65, color: val("light-color") || p.color, kind, flicker: $<HTMLInputElement>("light-flicker").checked, attachedTo: selected[0]?.id });
  await saveRoomData();
  setSavedStatus(selected.length ? "Luz anexada à posição do token selecionado." : "Sem token selecionado: luz fixa criada em (0,0).");
});
$("add-door").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode criar portas.");
  data.doors.push({ id: uid(), x1: num("door-x1"), y1: num("door-y1"), x2: num("door-x2"), y2: num("door-y2"), kind: val("door-kind") as Door["kind"], open: false });
  await saveRoomData();
  setSavedStatus("Porta criada fechada; bloqueio local depende da extensão aberta.");
});
$("add-wall").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode criar barreiras.");
  const blocksVision = $<HTMLInputElement>("blocks-vision").checked;
  const blocksMovement = $<HTMLInputElement>("blocks-movement").checked;
  if (!blocksVision) return setStatus(blocksMovement ? "Owlbear não oferece parede só de movimento neste modo; marque ‘Bloquear visão’ também." : "Ative pelo menos um bloqueio para criar a parede.");
  const start = { x: num("wall-x1"), y: num("wall-y1") }, end = { x: num("wall-x2"), y: num("wall-y2") };
  if (!validPoint(start) || !validPoint(end) || segmentLength(start, end) < 8) return setStatus("Coordenadas inválidas ou traço curto demais (mínimo 8 px).");
  data.barriers.push({ id: uid(), x1: start.x, y1: start.y, x2: end.x, y2: end.y, blocksVision, blocksMovement });
  await saveRoomData();
  setSavedStatus("Barreira registrada; geometria local depende da extensão aberta.");
});
$("set-vision").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode configurar o registro de visão.");
  const selected = await getSelection();
  if (!selected.length) return setStatus("Selecione um ou mais tokens.");
  const radius = num("vision-radius");
  if (!Number.isFinite(radius) || radius < 0 || radius > 3000) return setStatus("Alcance deve ser um número entre 0 e 3000 px.");
  for (const token of selected) data.tokenVision[token.id] = radius;
  await saveRoomData();
  setSavedStatus(`Alcance registrado para ${selected.length} token(s); a luz local não cria privacidade nem altera permissões.`);
});
$("clear-vision").addEventListener("click", async () => {
  if (!(await canEdit())) return setStatus("Somente o mestre pode alterar o registro de visão.");
  const selected = await getSelection();
  if (!selected.length) return setStatus("Selecione um ou mais tokens.");
  for (const token of selected) delete data.tokenVision[token.id];
  await saveRoomData();
  setSavedStatus("Registro de visão removido; visão do token não é alterada.");
});
document.addEventListener("click", async event => {
  const target = event.target as HTMLElement;
  const delLight = target.dataset.delLight;
  const toggleDoor = target.dataset.toggleDoor;
  const delDoor = target.dataset.delDoor;
  const delWall = target.dataset.delWall;
  if (delLight !== undefined && isGM) data.lights.splice(Number(delLight), 1);
  if (toggleDoor) {
    const door = data.doors.find(d => d.id === toggleDoor);
    if (door && (isGM || door.kind === "common")) door.open = !door.open;
    else return setStatus("Essa porta só pode ser operada pelo mestre.");
  }
  if (delDoor && isGM) data.doors = data.doors.filter(d => d.id !== delDoor);
  if (delWall !== undefined && isGM) data.barriers.splice(Number(delWall), 1);
  if (toggleDoor && !isGM) await saveRoomData(true);
  else if (delLight !== undefined || toggleDoor || delDoor || delWall !== undefined) await saveRoomData();
});
$("refresh").addEventListener("click", async () => {
  await loadRoomData();
  await rebuildLocalGeometry();
  await syncTokenVision();
  render();
  setSavedStatus("Dados recarregados da sala.");
});

OBR.onReady(async () => {
  try {
    isGM = await canEdit();
    try {
      await registerDrawingModes();
    } catch (modeError) {
      modesReady = false;
      console.warn("Modos de desenho indisponíveis; os controles existentes continuam ativos", modeError);
    }
    OBR.scene.onReadyChange(async ready => {
      sceneReady = ready;
      if (!ready) geometryApplied = false;
      if (ready) {
        try {
          await loadRoomData();
          await rebuildLocalGeometry();
          await syncTokenVision();
          render();
          setSavedStatus("Cena pronta; geometria e visão local sincronizadas.");
        } catch (error) {
          console.error(error);
          setStatus("Não foi possível sincronizar a cena; tente Atualizar.");
        }
      } else {
        setStatus("Cena não pronta; a geometria local ainda não foi aplicada.");
      }
    });
    sceneReady = await OBR.scene.isReady();
    await loadRoomData();
    if (sceneReady) {
      await rebuildLocalGeometry();
      await syncTokenVision();
      render();
      setSavedStatus("Cena pronta; dados e visão local carregados. Consulte os limites nas abas.");
    } else {
      render();
      setStatus("Dados carregados; aguardando cena pronta para aplicar a geometria local.");
    }
    OBR.room.onMetadataChange(async metadata => {
      if (pendingSaveCount) return; // The sync writer already reads back our serialized writes.
      const next = metadata[ROOM_KEY];
      if (next) {
        await loadRoomData();
        await rebuildLocalGeometry();
        await syncTokenVision();
        render();
      }
    });
    OBR.scene.items.onChange(() => { if (sceneReady) void syncTokenVision(); });
    OBR.player.onChange(async () => {
      isGM = await canEdit();
      render();
      await syncTokenVision();
    });
  } catch (error) {
    console.error(error);
    setStatus("Falha ao iniciar. Abra a extensão dentro de uma sala Owlbear Rodeo.");
  }
});
