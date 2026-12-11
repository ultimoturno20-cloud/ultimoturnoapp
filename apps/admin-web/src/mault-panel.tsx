import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { defaultMaultSyncConfig, inventoryTags, maultCopyFingerprint, maultResolvedImageMatches, type MaultSyncConfig, type MaultCopyView, type MaultSamplePreview, type MaultImageResult, type MaultPricedIntakePreview } from "@ultimoturno/domain";
import type { ApiOptions } from "./admin-api.js";
import { readAllMault } from "./mault-reading.js";
import { importApprovedMault } from "./mault-approved-import.js";
import "./mault-panel.css";

type Status = { configured: boolean; config: MaultSyncConfig; version: number; baselineComplete: boolean; lastSyncAt: string | null; morePages: boolean; totals: Record<string, number> };
type Page = { copies: MaultCopyView[]; totals: Record<string, number>; offset: number; limit: number };
type Request = <T>(path: string, options?: ApiOptions) => Promise<T>;
export type MaultPanelHandle = { refresh: () => Promise<void> };
const tabs = [{id:"intake",label:"Cargar stock"},{id:"cards",label:"Cartas y estados"},{id:"connection",label:"Conexión y colecciones"}] as const;
type Tab = typeof tabs[number]["id"];
const labels: Record<string,string> = {baseline:"Ya estaban en Mault",pending:"Nuevas por revisar",ready:"Verificadas",review:"Necesitan revisión",imported:"Cargadas al inventario"};
const descriptions: Record<string,string> = {
  baseline:"Registrada en la primera lectura. Todavía no fue ingresada a UltimoTurno por esta conexión.",
  pending:"Detectada después de la primera lectura. Falta revisar sus datos antes de cargarla.",
  ready:"Datos e imagen verificados. Se sumará al stock cuando confirmes la carga.",
  review:"Tiene datos pendientes de resolver antes de poder cargarla.",
  imported:"Esta copia ya fue ingresada desde Mault. Su registro evita volver a sumarla.",
};
const reasonLabel = (reason:string) => ({source_approval_required:"Aprobá esta carta en Mault.",source_storage_required:"Asignale una caja o ubicación en Mault.",condition_confirmation_required:"Confirmá la condición física de esta copia.",source_needs_review:"Esta carta necesita revisión en Mault.",unsupported_game:"El juego de esta carta no está habilitado.",collection_not_enabled:"Seleccioná su colección en Conexión y colecciones.",unsupported_condition:"Revisá la condición informada por Mault.",unsupported_language:"Revisá el idioma informado por Mault.",incomplete_identity:"Faltan datos de la carta: nombre, expansión o número.",stamp_not_reported:"Mault no informó si la carta tiene estampa.",unsupported_or_conflicting_finish:"Revisá si la carta es normal, holo o tiene otro acabado.",source_unavailable:"No pudimos consultar esta copia en Mault. Volvé a intentar.",identity_changed_after_import:"Los datos cambiaron después del ingreso. Revisá la copia antes de continuar.",import_requires_review:"Revisá la ficha y el precio existente antes de cargar esta copia.",verified_image_required:"Verificá que la imagen corresponda a esta edición e idioma."}[reason] || (/^[a-z_]+$/.test(reason)?"Revisá los datos de esta carta antes de cargarla.":reason));

export const MaultPanel = forwardRef<MaultPanelHandle,{request:Request}>(function MaultPanel({request},ref) {
  const [tab,setTab]=useState<Tab>("intake");
  const [status,setStatus]=useState<Status|null>(null),[draft,setDraft]=useState(defaultMaultSyncConfig);
  const [version,setVersion]=useState(0),[page,setPage]=useState<Page|null>(null);
  const [collections,setCollections]=useState<Array<{id:string;name:string}>>([]);
  const [filter,setFilter]=useState("all"),[offset,setOffset]=useState(0),[selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState("");
  const [condition,setCondition]=useState(false),[notCounted,setNotCounted]=useState(false);
  const [sample,setSample]=useState<MaultSamplePreview|null>(null);
  const [pricedPreview,setPricedPreview]=useState<MaultPricedIntakePreview|null>(null);
  const [reading,setReading]=useState(false),[progress,setProgress]=useState("");
  const [importingApproved,setImportingApproved]=useState(false);
  const active=useRef(false),stopReading=useRef(false),mounted=useRef(true);
  const pageRequestVersion=useRef(0);
  const [tagTexts,setTagTexts]=useState<Record<string,string>>({});
  const [failedImages,setFailedImages]=useState<Set<string>>(new Set());
  const [imageErrors,setImageErrors]=useState<Record<string,string>>({}),[imagesLoading,setImagesLoading]=useState(false),[imageRetry,setImageRetry]=useState(0);
  const imageAttempts=useRef(new Set<string>()),imagePending=useRef<Promise<MaultImageResult>|null>(null);
  const imageKey=(row:MaultCopyView)=>JSON.stringify([row.copyId,maultCopyFingerprint(row.copy),row.copy.name,row.copy.setName]);
  const imagePageKey=page?JSON.stringify([filter,offset,page.copies.map(imageKey)]):"";
  const failedImageKey=[...failedImages].sort().join("|");
  async function refresh(loadDraft=false,nextOffset=offset) {
    const requestVersion=++pageRequestVersion.current;
    const result=await request<Status>("/integrations/mault/status");
    if(!mounted.current||requestVersion!==pageRequestVersion.current)return;
    setStatus(result);
    if(loadDraft||!status){setDraft(result.config);setVersion(result.version);setTagTexts({});}
    const next=await request<Page>(`/integrations/mault/preview?status=${filter}&offset=${nextOffset}`);
    if(mounted.current&&requestVersion===pageRequestVersion.current)setPage(next);
  }
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stopReading.current=true;};},[]);
  useEffect(()=>{
    const controller=new AbortController();
    void request<Status>("/integrations/mault/status",{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setStatus(result);setDraft(result.config);setVersion(result.version);}
    }).catch(error=>{if(!controller.signal.aborted)setFeedback(error instanceof Error?error.message:"No pudimos consultar la conexión con Mault.");});
    return()=>controller.abort();
  },[request]);
  useEffect(()=>{
    const controller=new AbortController(),requestVersion=++pageRequestVersion.current;setPage(null);
    void request<Page>(`/integrations/mault/preview?status=${filter}&offset=${offset}`,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted&&requestVersion===pageRequestVersion.current)setPage(result);})
      .catch(error=>{if(!controller.signal.aborted&&requestVersion===pageRequestVersion.current)setFeedback(error instanceof Error?error.message:"No pudimos mostrar las cartas. Usá Actualizar estado para reintentar.");});
    return()=>controller.abort();
  },[filter,offset,request]);
  useEffect(()=>{
    if(!page||!status?.configured||busy||tab==="connection")return;
    let cancelled=false;
    const rows=page.copies;
    async function resolveVisible(){
      setImagesLoading(true);
      try{
        await imagePending.current?.catch(()=>undefined);
        for(const row of rows){
          if(cancelled||active.current||!mounted.current)break;
          const key=imageKey(row);
          if(row.appliedAt||imageAttempts.current.has(key)||(maultResolvedImageMatches(row.copy,row.resolved)&&!failedImages.has(row.resolved.imageUrl)))continue;
          imageAttempts.current.add(key);
          const pending=request<MaultImageResult>("/integrations/mault/images/resolve",{method:"POST",body:{copyId:row.copyId}});
          imagePending.current=pending;
          try{
            const result=await pending;
            if(!cancelled&&!active.current&&mounted.current){
              setPage(current=>current?{...current,copies:current.copies.map(copy=>copy.copyId===row.copyId&&imageKey(copy)===key?result.copy:copy)}:current);
              setImageErrors(previous=>{const next={...previous};if(result.imageError)next[row.copyId]=result.imageError;else delete next[row.copyId];return next;});
              if(!result.imageError&&result.copy.resolved&&failedImages.has(result.copy.resolved.imageUrl))setFailedImages(previous=>{const next=new Set(previous);next.delete(result.copy.resolved!.imageUrl);return next;});
            }
          }catch(failure){
            if(!cancelled&&!active.current&&mounted.current)setImageErrors(previous=>({...previous,[row.copyId]:failure instanceof Error?failure.message.replace(/^(GET|PUT|POST) .+ -> \d+: /,""):"No pudimos buscar la imagen. Reintentá con Actualizar estado."}));
            if((failure as {status?:number})?.status===401||(failure as {status?:number})?.status===403)break;
          }finally{if(imagePending.current===pending)imagePending.current=null;}
        }
      }finally{if(!cancelled&&mounted.current)setImagesLoading(false);}
    }
    void resolveVisible();
    return()=>{cancelled=true;};
  },[imagePageKey,status?.configured,busy,tab,imageRetry,failedImageKey,request]);
  async function act(action:()=>Promise<void>){
    if(active.current)return;active.current=true;setBusy(true);setImagesLoading(false);setFeedback("");setSample(null);setPricedPreview(null);setNotCounted(false);
    try{await imagePending.current?.catch(()=>undefined);await action();}catch(error){if(mounted.current)setFeedback(error instanceof Error?error.message.replace(/^(GET|PUT|POST) .+ -> \d+: /,""):"No pudimos completar la acción. Actualizá el estado para comprobar el resultado.");}
    finally{active.current=false;if(mounted.current)setBusy(false);}
  }
  useImperativeHandle(ref,()=>({refresh:async()=>{if(!active.current&&!imagePending.current)await refresh(false);}}));
  async function readEverything(){
    setSelected([]);setCondition(false);setOffset(0);
    stopReading.current=false;imageAttempts.current.clear();setImageErrors({});setReading(true);setProgress("Conectando con Mault…");
    try{
      const result=await readAllMault(request,(_pages,copies)=>{if(mounted.current)setProgress(`${copies} copias recibidas de Mault en esta lectura.`);},()=>stopReading.current);
      if(mounted.current){await refresh(false,0);setFeedback(result.complete?"Listado actualizado con Mault. Las copias que ya no existen allí se retiraron de este listado. El stock, los precios y el historial de ingresos se conservan.":"Lectura detenida y avance guardado. Pulsá Traer cartas de Mault para continuar desde ahí.");}
    }finally{if(mounted.current)setReading(false);}
  }
  async function importNewApproved(){
    stopReading.current=false;setSelected([]);setCondition(false);setOffset(0);setReading(true);setImportingApproved(true);setProgress("Conectando con Mault…");
    try {
      const result=await importApprovedMault(request,(message,committing)=>{if(mounted.current){setProgress(message);setReading(!committing);}},()=>stopReading.current||!mounted.current);
      if(!mounted.current)return;
      let refreshWarning="";
      try {await refresh(false,0);} catch {refreshWarning=" No se pudo actualizar la pantalla; recargá para ver las cantidades.";}
      setPricedPreview(result.preview);
      if(result.preview&&!result.preview.canApply){setFeedback("Hay datos o precios pendientes. No se cargó ninguna copia; abajo se indica qué falta resolver."+refreshWarning);}
      else setFeedback((result.stopped?"Carga detenida antes de sumar stock.":result.imported||result.repeated?`Carga completada: ${result.imported} copia(s) agregadas; ${result.repeated} ya estaban ingresadas. Precios calculados por UT e importación automática apagada.`:"No hay copias nuevas aprobadas para cargar. Las históricas y las ya ingresadas no se vuelven a sumar.")+refreshWarning);
    } catch(error) { await refresh(false,0).catch(()=>undefined);throw error; }
    finally {if(mounted.current){setReading(false);setImportingApproved(false);}}
  }
  const money=(value:number|null,currency:string)=>value==null?"Sin precio":new Intl.NumberFormat("es-AR",{style:"currency",currency}).format(value);
  const total=page?(filter==="all"?Object.values(page.totals).reduce((a,b)=>a+b,0):page.totals[filter]||0):0;
  const blocked=!status?.configured?"Primero completá la conexión con Mault.":!status.config.enabled?"Activá la lectura en Conexión y colecciones.":status.config.autoImport?"La carga asistida requiere que la importación automática esté apagada.":!status.baselineComplete||status.morePages?"Primero traé el listado completo de Mault con el botón del paso 1.":!selected.length?"Elegí entre una y tres copias de la lista.":!condition&&!status.config.acceptRecordedCondition?"Confirmá que revisaste la condición física de las copias elegidas.":"";
  const filterControl=<label>Ver cartas por estado<select disabled={busy} value={filter} onChange={event=>{setFilter(event.target.value);setOffset(0);}}><option value="all">Todos los estados</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>;
  const pagination=page&&<div className="mault-toolbar mault-pagination"><button type="button" className="secondary-action" disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-50))}>Anteriores</button><span>{total?`${offset+1}–${Math.min(offset+50,total)} de ${total} copias`:"0 copias"}</span><button type="button" className="secondary-action" disabled={busy||offset+50>=total} onClick={()=>setOffset(offset+50)}>Siguientes</button></div>;
  function cardList(selectable:boolean){return <>
    <p className="mault-image-progress" role="status">{imagesLoading?"Buscando imágenes de estas cartas por nombre, número y expansión…":"Las imágenes se vinculan por nombre, número y expansión, respetando el idioma. Las coincidencias dudosas quedan para revisar."}</p>
    {!page&&<p role="status">Cargando cartas…</p>}
    {page&&!page.copies.length&&<p className="mault-empty">{total?"No hay cartas en esta página.":filter!=="all"?"No hay cartas con este estado.":"No hay copias en el listado actual. Traé las cartas de Mault para comprobarlo o actualizarlo después de escanear."}</p>}
    <div className="mault-copy-list" aria-label={selectable?"Cartas para elegir":"Cartas registradas desde Mault"}>{page?.copies.map(row=><article key={row.copyId}>
      {selectable?<label className="mault-check"><input type="checkbox" aria-label={`Seleccionar ${row.copy.name}`} checked={selected.includes(row.copyId)} disabled={busy||Boolean(row.appliedAt)||(!selected.includes(row.copyId)&&selected.length>=3)} onChange={event=>{setSample(null);setNotCounted(false);setCondition(false);setSelected(previous=>event.target.checked?[...previous,row.copyId]:previous.filter(id=>id!==row.copyId));}}/><strong>{row.copy.name}</strong></label>:<strong>{row.copy.name}</strong>}
      <div className="mault-copy-detail">{maultResolvedImageMatches(row.copy,row.resolved)&&!failedImages.has(row.resolved.imageUrl)?<img loading="lazy" src={row.resolved.imageUrl} alt={`${row.copy.name} · ${row.copy.language}`} onError={()=>setFailedImages(previous=>new Set([...previous,row.resolved!.imageUrl]))}/>:<span className="mault-no-image">{imageErrors[row.copyId]?"Revisar imagen":row.resolved?"Imagen no disponible":imagesLoading&&!row.appliedAt?"Buscando imagen":"Imagen pendiente"}</span>}
        <div><p>{row.copy.setName||row.copy.setCode} · #{row.copy.number}</p><p>{row.copy.language} · {row.copy.condition} · {row.copy.sourceFoilType||"Normal"}{row.copy.stamp?` · ${row.copy.stamp}`:""}</p><p>Colección: {status?.config.collections.find(c=>c.id===row.copy.collectionId)?.label||"Sin habilitar"}</p><p>{row.copy.location?`Ubicación: ${row.copy.location.name} · posición ${row.copy.location.position??"—"}`:"Falta asignar una ubicación en Mault"}</p><p><strong>{labels[row.status]||"Revisar"}</strong></p><p>{descriptions[row.status]}</p>{row.reasons.map(reason=><p key={reason}>{reasonLabel(reason)}</p>)}</div>
      </div>
      {imageErrors[row.copyId]&&<p className="mault-image-error">{reasonLabel(imageErrors[row.copyId])} Para reintentar la búsqueda usá Actualizar estado.</p>}
      {!row.appliedAt&&<MaultManualImage row={row} request={request} busy={busy} act={act} refresh={()=>refresh()}/>}
    </article>)}</div>{pagination}
  </>;}
  return <section className="panel mault-panel" aria-label="Gestión de MAULT">
    <div className="section-heading mault-heading"><div><p className="eyebrow">Escáner e inventario</p><h2>MAULT</h2><p>Gestioná las cartas escaneadas y su ingreso al stock de UltimoTurno desde acá.</p></div><button type="button" className="secondary-action" disabled={busy} onClick={()=>void act(async()=>{await refresh(false);imageAttempts.current.clear();setImageErrors({});setImageRetry(value=>value+1);})}>Actualizar estado</button></div>
    {feedback&&<p className="mault-feedback" role="status">{feedback}</p>}
    {!status&&<p>Cargando la conexión… Si aparece un error, usá Actualizar estado para reintentar.</p>}
    {status&&<>
      <div className="mault-overview"><div><span>Conexión con Mault</span><strong>{status.configured?"Lista":"Pendiente"}</strong></div><div><span>Importación automática</span><strong>{status.config.autoImport?"Activada":"Apagada · carga manual"}</strong></div><div><span>Copias en el listado</span><strong>{Object.values(status.totals).reduce((a,b)=>a+b,0)}</strong></div><div><span>Cargadas desde Mault</span><strong>{status.totals.imported||0}</strong></div></div>
      <nav className="mault-tabs" role="tablist" aria-label="Secciones de MAULT">{tabs.map((item,index)=><button key={item.id} type="button" role="tab" id={`mault-tab-${item.id}`} aria-controls={`mault-panel-${item.id}`} aria-selected={tab===item.id} tabIndex={tab===item.id?0:-1} disabled={busy} onClick={()=>setTab(item.id)} onKeyDown={event=>{const next=event.key==="ArrowRight"?(index+1)%tabs.length:event.key==="ArrowLeft"?(index+tabs.length-1)%tabs.length:event.key==="Home"?0:event.key==="End"?tabs.length-1:null;if(next!==null){event.preventDefault();setTab(tabs[next].id);document.getElementById(`mault-tab-${tabs[next].id}`)?.focus();}}}>{item.label}</button>)}</nav>
      <section className="mault-tab-content" role="tabpanel" id={`mault-panel-${tab}`} aria-labelledby={`mault-tab-${tab}`}>
      {tab==="connection"?<>
        <h3>Conexión y colecciones</h3><p>Elegí qué colecciones de Mault vas a usar y cómo identificar sus cartas en UltimoTurno. Guardar estas opciones no agrega unidades al stock.</p>
        {!status.configured&&<p className="mault-help">Falta vincular la clave API de Mault con este negocio en el servidor. Tu acceso a Mault con Google puede seguir igual; acá no necesitás la contraseña de Google.</p>}
        <form onSubmit={event=>{event.preventDefault();void act(async()=>{await request("/integrations/mault/config",{method:"PUT",body:{version,config:draft}});await refresh(true);setFeedback("Conexión y colecciones guardadas. Para actualizar la lista, volvé a Cargar stock y pulsá Traer cartas de Mault.");});}}><fieldset disabled={busy}>
          <label className="mault-check"><input type="checkbox" checked={draft.enabled} onChange={event=>setDraft({...draft,enabled:event.target.checked})}/>Permitir que UltimoTurno lea las cartas de Mault</label><p>Esto habilita el botón para traer el listado. Leer cartas no las suma al stock.</p>
          <h4>Colecciones que querés gestionar</h4><p>Las colecciones organizan las cartas en Mault. Las etiquetas te permiten identificarlas después en UltimoTurno.</p><button type="button" className="secondary-action" disabled={!status.configured} onClick={()=>void act(async()=>setCollections((await request<{collections:Array<{id:string;name:string}>}>("/integrations/mault/collections")).collections))}>Buscar colecciones de mi cuenta</button>
          <div className="mault-collections">{[...collections,...draft.collections.filter(c=>!collections.some(v=>v.id===c.id)).map(c=>({id:c.id,name:c.label}))].map(c=>{const rule=draft.collections.find(r=>r.id===c.id);return <div key={c.id}><label className="mault-check"><input type="checkbox" checked={Boolean(rule)} onChange={event=>setDraft({...draft,collections:event.target.checked?[...draft.collections,{id:c.id,label:c.name,tags:[c.name.toLowerCase()]}]:draft.collections.filter(r=>r.id!==c.id)})}/>{c.name}</label>{rule&&<label>Etiquetas de {c.name}<input value={tagTexts[c.id]??rule.tags.join(", ")} onChange={event=>{const text=event.target.value;setTagTexts(previous=>({...previous,[c.id]:text}));setDraft({...draft,collections:draft.collections.map(r=>r.id===c.id?{...r,tags:inventoryTags(text)}:r)});}}/></label>}</div>;})}</div>
          <p>Si cambiás las colecciones, la próxima lectura volverá a registrar el listado inicial. Los ingresos ya confirmados se conservan.</p>
          <h4>Datos que hay que revisar antes de cargar</h4>
          {([ ["requireReviewed","Exigir que la carta esté aprobada en Mault"],["requireStorage","Exigir una caja o ubicación asignada en Mault"],["acceptRecordedCondition","Usar la condición que informa Mault sin confirmarla en cada carga"] ] as const).map(([key,label])=><label key={key} className="mault-check"><input type="checkbox" checked={draft[key]} onChange={event=>setDraft({...draft,[key]:event.target.checked})}/>{label}</label>)}
          <p>La condición NM puede ser un valor inicial del escáner. Confirmala con la carta física antes de cargarla.</p>
          <details><summary>Opciones avanzadas: modos anteriores de ingreso</summary><div className="mault-options"><label className="mault-check"><input type="checkbox" checked={draft.autoImport} onChange={event=>setDraft({...draft,autoImport:event.target.checked})}/>Permitir el ingreso automático de nuevas copias verificadas</label><p>Dejala apagada para usar el botón de importación manual. Ese botón toma la aprobación de Mault y calcula el precio con las reglas de UT.</p><label>Precio único ARS para modos anteriores (opcional)<input type="number" min={800} step={100} value={draft.newItemPriceArs??""} onChange={event=>setDraft({...draft,newItemPriceArs:event.target.value?Number(event.target.value):null})}/></label><p>Este importe solo pertenece a los modos anteriores de ingreso. El botón «Importar nuevas confirmadas de Mault» calcula los precios con UT y no usa este valor.</p></div></details>
          <div className="mault-toolbar"><button type="submit" className="primary-action">Guardar conexión y colecciones</button><button type="button" className="secondary-action" onClick={()=>void act(()=>refresh(true))}>Descartar cambios</button></div>
        </fieldset></form>
      </>:tab==="cards"?<>
        <h3>Cartas y estados</h3><p>Una copia puede figurar en Mault sin estar cargada en UltimoTurno. «Ya estaban en Mault» significa que estaba en la primera lectura; «Cargadas al inventario» indica un ingreso confirmado desde esta conexión.</p>
        <div className="mault-summary">{Object.entries(labels).map(([key,label])=><span key={key}>{label}: <strong>{status.totals[key]||0}</strong></span>)}</div><div className="mault-toolbar">{filterControl}<button type="button" className="secondary-action" onClick={()=>setTab("intake")}>Ir a cargar stock</button></div>{cardList(false)}
      </>:<>
        <section className="mault-step"><h3>Importar las nuevas confirmadas en Mault</h3><p>Escaneá y aprobá las cartas en Mault. Este botón trae las nuevas, vincula sus imágenes y calcula el precio con las reglas actuales de UT al sumarlas al stock. Crea la ficha si hace falta y actualiza el precio de las cartas del lote. Para esta prueba admite hasta tres copias.</p>
          <button type="button" className="primary-action" disabled={busy||!status.configured||!status.config.enabled||status.config.autoImport||!status.config.acceptRecordedCondition||!status.config.requireReviewed} onClick={()=>void act(importNewApproved)}>Importar nuevas confirmadas de Mault</button>
          {(!status.config.acceptRecordedCondition||!status.config.requireReviewed)&&<p>Para usar este flujo, activá una sola vez «Usar la condición que informa Mault» y «Exigir que la carta esté aprobada en Mault» en Conexión y colecciones.</p>}
          {importingApproved&&progress&&<p role="status" aria-live="polite">{progress}</p>}
          {importingApproved&&reading&&<button type="button" className="secondary-action" onClick={()=>{stopReading.current=true;}}>Detener antes de cargar</button>}
          <p>Es una carga manual: la importación automática sigue apagada. Las copias históricas y las ya ingresadas quedan fuera de este botón.</p>
          <p>La aprobación y la condición se toman de Mault. Si falta una imagen exacta o una referencia de precio, no se carga el lote y se muestra el motivo.</p>
        </section>
        {pricedPreview&&<section className="mault-step" aria-label="Resultado de la importación"><h3>{pricedPreview.canApply?"Precios calculados por UT":"Pendientes antes de cargar"}</h3>{pricedPreview.lines.map(line=><article className="mault-sample-line" key={line.copyId}><strong>{line.name}</strong><p>{line.expansion} · #{line.number} · {line.language} · {line.condition} · {line.finish}</p>{line.salePrice&&<p>Precio UT: {money(line.salePrice.priceArs,"ARS")} · {money(line.salePrice.priceUsd,"USD")} · {({coolstuff:"CoolStuff",tcgplayer:"TCGplayer",pricecharting:"PriceCharting"})[line.salePrice.source]}</p>}{line.reasons.map(reason=><p key={reason}>{reasonLabel(reason)}</p>)}</article>)}</section>}
        <details><summary>Carga individual e histórico (opciones de revisión)</summary>
        <p className="mault-help">La carga asistida agrega hasta tres copias por vez a cartas que ya tienen ficha y precio en UltimoTurno. Conserva sus precios de venta. Cada entrada de Mault representa una copia física.</p>
        <section className="mault-step"><h3>1. Traé el listado de Mault</h3><p>Lee el listado completo y, al terminar, retira de esta pantalla las copias que ya no existen en Mault. Conserva el stock, los precios y el historial de ingresos.</p><div className="mault-toolbar"><button type="button" className="primary-action" disabled={busy||!status.configured||!status.config.enabled} onClick={()=>void act(readEverything)}>{reading?"Trayendo cartas de Mault…":"Traer cartas de Mault"}</button>{reading&&<button type="button" className="secondary-action" onClick={()=>{stopReading.current=true;setProgress(previous=>previous+" Deteniendo la lectura actual…");}}>Detener lectura</button>}</div>
          {(!status.configured||!status.config.enabled)&&<button type="button" className="secondary-action" disabled={busy} onClick={()=>setTab("connection")}>Revisar conexión y colecciones</button>}
          {progress&&<p role="status" aria-live="polite">{progress}</p>}<p>{status.baselineComplete&&!status.morePages?"El listado está completo. Podés elegir las copias para cargar.":"Falta completar la lectura. El avance se guarda para que puedas continuar si se interrumpe."}</p>
        </section>
        <section className="mault-step"><h3>2. Elegí las copias que querés agregar al stock</h3><p>Podés elegir copias que ya estaban en Mault; no hace falta volver a escanearlas. Elegí solo las que todavía no contabilizaste en UltimoTurno.</p><div className="mault-toolbar">{filterControl}<strong>{selected.length} de 3 copias elegidas</strong></div>{cardList(true)}
          {!status.config.acceptRecordedCondition&&<label className="mault-check"><input type="checkbox" disabled={busy||!selected.length} checked={condition} onChange={event=>{setCondition(event.target.checked);setSample(null);setNotCounted(false);}}/>Revisé la condición física de las copias elegidas</label>}<p>Al revisar la carga se comprueban la imagen y los datos, y se busca la misma carta en tu inventario. Todavía no se suman unidades.</p>{blocked&&<p className="mault-next-action">{blocked}</p>}
          <button type="button" className="primary-action" disabled={busy||Boolean(blocked)} onClick={()=>void act(async()=>{const result=await request<MaultSamplePreview>("/integrations/mault/sample",{method:"POST",body:{copyIds:selected,conditionConfirmed:condition}});await refresh();setSample(result);setFeedback("Revisión lista. Mirá el resumen del paso 3 antes de sumar las copias al stock.");})}>Revisar carga sin sumar stock</button>
        </section>
        </details>
        {sample&&<section className="mault-step" aria-label="Revisión de la carga"><h3>3. Comprobá el resultado y confirmá la carga</h3><p>Esta es la cantidad que tendrías al agregar las copias elegidas. El ingreso se realiza únicamente al confirmar con el botón de abajo.</p>{sample.lines.map(line=><article className="mault-sample-line" key={line.copy.copyId}><strong>{line.copy.copy.name}</strong><p>{line.copy.copy.setName||line.copy.copy.setCode} · #{line.copy.copy.number} · {line.copy.copy.language} · {line.copy.copy.condition} · {line.copy.copy.sourceFoilType||"Normal"}{line.copy.copy.stamp?` · ${line.copy.copy.stamp}`:""}</p><p>Ubicación: {line.copy.copy.location?.name||"Sin ubicación"}</p><p>Cantidad física en stock: {line.quantityBefore??"Sin coincidencia"} → {line.quantityAfter??"Pendiente"}</p><p>Precio de venta que se conserva: {money(line.priceArs,"ARS")} · {money(line.priceUsd,"USD")}</p>{line.reasons.map(reason=><p key={reason}>{reasonLabel(reason)}</p>)}</article>)}
          {sample.canApply?<><label className="mault-check"><input type="checkbox" disabled={busy} checked={notCounted} onChange={event=>setNotCounted(event.target.checked)}/>Estas copias físicas todavía no están contabilizadas en el stock de UltimoTurno</label><p>Confirmar suma una unidad por cada copia elegida. Las reservas y los precios existentes se conservan.</p><button type="button" className="primary-action" disabled={busy||!notCounted} onClick={()=>void act(async()=>{const result=await request<{imported:number;repeated:number}>("/integrations/mault/sample/apply",{method:"POST",body:{copyIds:sample.lines.map(line=>line.copy.copyId),conditionConfirmed:condition,confirmNotCounted:notCounted,expected:sample.lines.map(line=>({copyId:line.copy.copyId,fingerprint:maultCopyFingerprint(line.copy.copy),inventoryItemId:line.inventoryItemId}))}});setSelected([]);setCondition(false);await refresh();setFeedback(`Carga completada: ${result.imported} copia(s) agregadas al stock. ${result.repeated} ya tenían un ingreso registrado. Los precios y la importación automática se mantienen como estaban.`);})}>Sumar {sample.lines.length} copia(s) al stock</button></>:<div className="mault-help"><p>Hay datos pendientes. Resolvé los motivos indicados y volvé a revisar la carga.</p><p>Si falta una coincidencia o un precio, completá primero la ficha de esa carta en Inventario. La carga asistida usa esa ficha sin asignar un precio nuevo.</p><a className="secondary-action" href="/admin/inventario/cargar-stock">Abrir carga de inventario</a></div>}
        </section>}
      </>}
      </section>
    </>}
  </section>;
});

function MaultManualImage({row,request,busy,act,refresh}:{row:MaultCopyView;request:Request;busy:boolean;act:(action:()=>Promise<void>)=>Promise<void>;refresh:()=>Promise<void>}){
  const [url,setUrl]=useState(""),[confirmed,setConfirmed]=useState(false);
  const identity=maultCopyFingerprint(row.copy);
  useEffect(()=>{setConfirmed(false);setUrl("");},[identity,row.copy.name,row.copy.setName]);
  return <details><summary>Revisar o confirmar la imagen</summary><p>Usá una imagen de esta misma carta, expansión, idioma, acabado y estampa.</p><label>Dirección de la imagen<input type="url" value={url} onChange={event=>setUrl(event.target.value)}/></label><label className="mault-check"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>La imagen corresponde a esta edición, idioma, acabado y estampa</label><button type="button" className="secondary-action" disabled={busy||!url||!confirmed} onClick={()=>void act(async()=>{await request("/integrations/mault/verify-image",{method:"POST",body:{copyId:row.copyId,imageUrl:url,confirmIdentity:true,stamp:row.copy.stamp}});setConfirmed(false);await refresh();})}>Guardar verificación de imagen</button></details>;
}
