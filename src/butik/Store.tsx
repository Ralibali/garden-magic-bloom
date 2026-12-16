import {useCallback,useEffect,useRef,useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import {Heart,ShoppingBag,Search,X,ArrowRight,Plus,Minus,Check,ArrowDownRight,LayoutGrid,List,SlidersHorizontal} from "lucide-react";
import {searchShopProducts,shopSearchSuggestions,type ShopSort} from "../lib/shop/search";
import {PreviewAccess, type PreviewItems} from "./PreviewAccess";
import envelope from "./preview.json";
import catalogStyle from "./catalog.css?raw";
import design from "./juice.css?raw";
import layout from "./store.css?raw";

const theme=envelope.theme;
type Product = PreviewItems[number] & {identifier?:string;maker?:string;responsible?:string;safety?:string};
type Item = {sku:string;quantity:number;text:string;extra:boolean};
type Settings = {version?:string;phone?:string;returns?:string;notice?:string;shipping:number;free:number;email?:string;delivery?:string;terms?:string;privacy?:string;seller?:string;reg?:string;address?:string;hero?:string;intro?:string;cover?:string};
type Catalog = {opened:boolean;test:boolean;settings:Settings;products:Product[]};
type Receipt = {paid:boolean;number:number;total:number;tracking:string;status:string;requested:boolean;items:{name:string;quantity:number}[]};
const endpoint="https://cyymcdqkpvcvwjoqxbco.functions.supabase.co/butik";
const sample=import.meta.env.DEV&&(location.protocol==="file:"||new URLSearchParams(location.search).get("forhandsvisa")==="1");
const brand=theme.channel, hen=brand==="hons", garden=brand==="odling";
const key="aurora.shop.1."+brand;
const money=(ore:number)=>new Intl.NumberFormat("sv-SE",{style:"currency",currency:"SEK",minimumFractionDigits:0,maximumFractionDigits:2}).format(ore/100);

class RequestError extends Error{
  readonly status:number;
  constructor(message:string,status:number){super(message);this.status=status;}
}
async function request<T>(action:string,data:object={}):Promise<T>{
  const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,action,channel:brand}),signal:AbortSignal.timeout(18000)});
  const v=await r.json();if(!r.ok||v.error)throw new RequestError(v.error||"Försök igen om en stund.",r.status);return v;
}
function read<T>(id:string,fallback:T):T{
  try{return JSON.parse(sessionStorage.getItem(id)||"null")??fallback;}catch{return fallback;}
}
function write(id:string,data:unknown){try{sessionStorage.setItem(id,JSON.stringify(data));}catch{/* In-memory cart still works. */}}
function photo(p:Product){return <img loading="lazy" decoding="async" src={p.images[0]} alt={p.name}/>;}
function Dialog({children,label,close,wide=false}:{children:ReactNode;label:string;close:()=>void;wide?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const d=ref.current!;const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";d.showModal();
    return ()=>{d.close();document.body.style.overflow=previous;};
  },[]);
  return <dialog aria-label={label} ref={ref} className={wide?"panel wide":"panel"} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===ref.current)close();}}>
    <div className="inside"><div className="paneltop"><strong>{label}</strong><button className="tool" aria-label="Stäng" onClick={close}><X/></button></div>{children}</div>
  </dialog>;
}
export default function Store(){
  const [shadow,setShadow]=useState<ShadowRoot | undefined>(undefined);
  const mount=useCallback((el:HTMLDivElement|null)=>{if(el)setShadow(el.shadowRoot||el.attachShadow({mode:"open"}));},[]);
  useEffect(()=>{
    const old=document.title;document.title="Butik · "+theme.name;
    const link=document.createElement("link");link.rel="stylesheet";link.href=theme.font;document.head.append(link);
    const robots=document.createElement("meta");robots.name="robots";robots.content="noindex,follow";document.head.append(robots);
    return ()=>{link.remove();robots.remove();document.title=old;};
  },[]);
  return <div ref={mount}>{shadow&&createPortal(<><style>{design+layout+catalogStyle}</style><Shop/></>,shadow)}</div>;
}
function Withdrawal({number,preview,done}:{number?:number;preview:boolean;done:()=>void}){
  const [detail,review]=useState(false),[name,who]=useState(""),[email,address]=useState(""),[order,identify]=useState(String(number||""));
  const [message,change]=useState("Hela beställningen"),[busy,wait]=useState(false),[error,fail]=useState("");
  const [proof,setProof]=useState("");
  async function send(){
    if(busy)return;
    wait(true);fail("");
    try{
      const data=preview?{at:Date.now(),sent:false}:await request<{at:number;sent:boolean}>("withdraw",{number:order.trim(),name:name.trim(),email:email.trim(),message:message.trim(),confirmed:true});
      if(!Number.isSafeInteger(data.at)||data.at<=0||typeof data.sent!=="boolean")throw new Error("Mottagningsbevis saknas.");
      const time=new Date(data.at).toLocaleString("sv-SE",{timeZone:"Europe/Stockholm",timeZoneName:"short"});
      setProof([preview?"Test av ångerfunktionen. Inget skickades.":theme.name+" · Mottagningsbevis för ånger", "Order #"+order.trim(), name.trim(), message.trim(), "Mottaget "+time,
        data.sent?"Beviset skickades även till din e-post.":"Spara beviset här. E-postutskicket är inte bekräftat.", "Mottagandet avgör inte om återbetalningen är klar."].join("\n"));
      done();
    }catch{fail("Vi kunde inte bekräfta att meddelandet kom fram. Kontrollera ordernummer och e-post eller mejla info@auroramedia.se direkt.");}
    finally{wait(false);}
  }
  if(proof)return <><p className="pre" role="status">{proof}</p><button className="primary" onClick={()=>{
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([proof],{type:"text/plain;charset=utf-8"}));a.download="Angerbevis-"+order.trim()+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }}>Spara mottagningsbevis</button></>;
  if(detail)return <><h2>Kontrollera din ånger</h2><p className="pre">{name} · Order #{order}{"\n"}{message}</p><p>Jag vill ångra detta köp och få mottagningsbeviset till {email}.</p>
    <button className="under" disabled={busy} onClick={()=>review(false)}>Ändra uppgifter</button>
    <button className="primary" disabled={busy} onClick={send}>{busy?"Skickar …":"Bekräfta att jag ångrar köpet"}</button>{error&&<p role="alert">{error}</p>}</>;
  return <form className="withdraw" onSubmit={e=>{e.preventDefault();if(name.trim()&&message.trim()&&order.trim())review(true);}}>
    <p>Du kan ångra hela beställningen eller enstaka varor. Du behöver inte ange något skäl. Du kan också mejla <a href="mailto:info@auroramedia.se">info@auroramedia.se</a>.</p>
    <label>Namn<input autoComplete="name" required maxLength={150} value={name} onChange={e=>who(e.target.value)}/></label>
    <label>Ordernummer<input inputMode="numeric" pattern="[1-9][0-9]{0,14}" required value={order} onChange={e=>identify(e.target.value)}/></label>
    <label>E-post från beställningen<input autoComplete="email" type="email" required maxLength={180} value={email} onChange={e=>address(e.target.value)}/></label>
    <label>Varor som du ångrar<textarea required maxLength={1200} value={message} onChange={e=>change(e.target.value)}/></label>
    <small>Orderuppgifterna används för att registrera ångern och skicka ditt bevis via e-post. <a href={preview?"/butik/integritet?forhandsvisa=1":"/butik/integritet"} target="_blank" rel="noreferrer">Om personuppgifter</a></small>
    <button className="primary">Granska uppgifterna</button>
  </form>;
}
function Shop(){
  const [items,setItems]=useState<PreviewItems>();
  useEffect(()=>{
    // Local design fixtures are excluded entirely from the production build.
    if(import.meta.env.DEV && sample)void import("./theme.json").then(m=>setItems(m.default.products));
  },[]);
  if(sample&&!items)return null;
  return <Storefront key={items?"preview":"shop"} previewItems={items} setItems={setItems}/>;
}

function Storefront({previewItems,setItems}:{previewItems?:PreviewItems;setItems:(items?:PreviewItems)=>void}){
  const preview=!!previewItems;
  const privateView=preview&&!sample;
  function lock(){
    history.replaceState(null,"","/butik");
    setItems(undefined);
    window.scrollTo(0,0);
  }
  const [data,setData]=useState<Catalog | undefined>(()=>previewItems?{opened:true,test:true,products:previewItems,settings:{shipping:5900,free:49900,delivery:"Simulerad leverans inom Sverige"}}:undefined),[error,fail]=useState("");
  const [query,search]=useState(""),[category,filter]=useState("all"),[sort,sortBy]=useState<ShopSort>("featured");
  const [onlySaved,favorites]=useState(false);
  const [saved,save]=useState<string[]>(()=>privateView?[]:read<string[]>(key+".saved",[]));
  const orderId=preview?undefined:location.hash.match(/^#order=([a-f0-9-]{36})$/)?.[1];
  const cartKey=key+(preview?".demo":".cart");
  const [cart,setCart]=useState<Item[]>(()=>privateView?[]:read<Item[]>(cartKey,[]));
  const entry=location.pathname.split("/")[2];
  const [accepted,accept]=useState(false),[withdrawn,register]=useState(false);
  const [panel,setPanel]=useState(entry==="angra"?"withdraw":entry==="integritet"?"privacy":entry==="villkor"?"terms":orderId?"order":location.hash==="#korg"?"cart":"");
  const [receipt,setReceipt]=useState<Receipt | undefined>(undefined),[busy,setBusy]=useState(false);
  const [product,pick]=useState<Product | undefined>(undefined),[image,showImage]=useState(0),[custom,personalize]=useState("");
  const [qty,quantity]=useState(1),[extra,up]=useState(false);
  const [resume,backTo]=useState("");
  const shelf=useRef<HTMLElement>(null),input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let alive=true;
    async function init(){
      const cancelled=location.hash.match(/^#avbruten=([a-f0-9-]{36})$/)?.[1];
      if(cancelled&&cancelled===read(cartKey+".id","")){
        const r=await request<{cancelled:boolean}>("cancel",{id:cancelled});
        if(!alive)return;
        if(!r.cancelled){location.replace(location.pathname+"#order="+cancelled);location.reload();return;}
        write(cartKey+".id","");history.replaceState(null,"",location.pathname);setPanel("cart");
      }
      const c=await request<Catalog>("catalog");
      if(alive){setData(c);accept(false);}
    }
    if(!preview)void init().catch(()=>{if(alive)fail("Kunde inte hämta butiken.");});
    return ()=>{alive=false;};
  },[preview,cartKey]);
  useEffect(()=>{
    if(!orderId||preview)return;
    let alive=true,timer=0,attempt=0;
    async function poll(){
      try{
        const r=await request<Receipt>("receipt",{id:orderId});if(!alive)return;
        setReceipt(r);
        if(r.paid&&read(cartKey+".id","")===orderId){setCart([]);write(cartKey,[]);write(cartKey+".id","");}
        else if(!r.paid&&r.status==="reserved"&&++attempt<12)timer=window.setTimeout(poll,2600);
      }catch{if(alive)fail("Det gick inte att läsa ordern. Ladda om sidan.");}
    }
    void poll();return ()=>{alive=false;clearTimeout(timer);};
  },[orderId,cartKey,preview]);
  const products=data?.products||[];
  const s:Settings=data?.settings||{shipping:0,free:0};
  const [cap,setCap]=useState("");
  const [inStock,setInStock]=useState(false);
  const [listView,setListView]=useState(false);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [limit,setLimit]=useState(24);
  const categories=Array.from(new Set(products.map(p=>p.category).filter(Boolean)));
  const maxPrice=products.reduce((max,p)=>Math.max(max,Math.ceil(p.price_ore/100)),1);
  const go=(focus=false)=>{
    if(focus) input.current?.focus({preventScroll:true});
    requestAnimationFrame(()=>shelf.current?.scrollIntoView({block:"start"}));
  };
  function reset(){
    favorites(false);filter("all");search("");sortBy("featured");
    setInStock(false);setCap("");setLimit(24);setFiltersOpen(false);
  }
  function browse(c:string){reset();filter(c);go();}
  function chooseCategory(c:string){filter(c);setLimit(24);go();}
  function changeSearch(value:string){
    search(value);setLimit(24);
    if(value&&shelf.current&&Math.abs(shelf.current.getBoundingClientRect().top-105)>65)go();
  }
  const facets=products.filter(p=>(!onlySaved||saved.includes(p.sku))
    &&(!inStock||p.stock>0)&&(!cap||p.price_ore<=Math.round(Number(cap)*100)));
  const allMatches=searchShopProducts(facets,query,"all",sort);
  const filtered=category==="all"?allMatches:allMatches.filter(p=>p.category===category);
  const hasFilters=onlySaved||query.trim()||category!=="all"||cap||inStock;
  const filterCount=Number(category!=="all")+Number(!!cap)+Number(inStock);
  const categoryChoices=<>
    <div className="shop-cats" role="group" aria-label="Kategorier">
      {["all",...categories].map(c=><button key={c} aria-pressed={category===c} onClick={()=>{chooseCategory(c);setFiltersOpen(false);}}>
        {c==="all"?"Alla kategorier":c}
        <span>{c==="all"?allMatches.length:allMatches.filter(p=>p.category===c).length}</span>
      </button>)}
    </div>
    <div className="shop-price">
      <label htmlFor="shop-max">Maxpris i kr</label>
      <input id="shop-max" type="number" step="any" min={0} placeholder={String(maxPrice)} value={cap}
        onChange={e=>{setCap(e.target.value===""?"":String(Math.max(0,Math.min(maxPrice,e.target.valueAsNumber))));setLimit(24);}}/>
      <input aria-label="Maxpris" type="range" min={0} max={maxPrice} value={cap===""?maxPrice:Math.min(Number(cap),maxPrice)}
        onChange={e=>{setCap(e.target.valueAsNumber===maxPrice?"":e.target.value);setLimit(24);}}/>
      <label className="shop-check"><input type="checkbox" checked={inStock} onChange={e=>{setInStock(e.target.checked);setLimit(24);}}/>Kan beställas</label>
    </div>
  </>;
  const stock=(p:Product)=>p.stock-cart.reduce((n,l)=>n+(l.sku===p.sku?l.quantity:0),0);
  const subtotal=cart.reduce((a,l)=>a+(products.find(p=>p.sku===l.sku)?.price_ore||0)*l.quantity,0);
  const shipping=s.free>0&&subtotal>=s.free?0:s.shipping;
  const total=subtotal+shipping;
  const stale=cart.some(l=>{const p=products.find(y=>y.sku===l.sku);return !p||stock(p)<0||!!p.prompt!==!!l.text;});
  const count=cart.reduce((n,l)=>n+l.quantity,0);
  const personal=products.find(p=>p.prompt&&p.stock>0&&p.category==="Skyltar")||products.find(p=>p.prompt&&p.stock>0);
  function open(p:Product,addon=false){
    pick(p);up(addon);quantity(1);showImage(0);personalize("");backTo(panel==="cart"?"cart":panel==="product"?resume:"");fail("");setPanel("product");
  }
  function change(items:Item[]){accept(false);setCart(items);if(!privateView){write(cartKey,items);write(cartKey+".id","");}fail("");}
  function add(p:Product,q=1,text="",addon=false){
    if(q>stock(p)||q<1||q>50||busy)return;
    if(p.prompt&&!text.trim()){open(p,addon);return;}
    const same=cart.find(l=>l.sku===p.sku&&l.text===text.trim());
    if(same&&same.quantity+q>50){fail("Högst 50 per rad.");return;}
    if(!same&&cart.length>=30){fail("Varukorgen rymmer 30 olika rader.");return;}
    change(same?cart.map(l=>l===same?{...l,quantity:l.quantity+q}:l):[...cart,{sku:p.sku,text:text.trim(),quantity:q,extra:addon}]);
    setPanel("cart");
  }
  function step(index:number,by:number){change(cart.map((l,i)=>i===index?{...l,quantity:l.quantity+by}:l).filter(l=>l.quantity>0));}
  function like(p:Product){
    const value=saved.includes(p.sku)?saved.filter(k=>k!==p.sku):[...saved,p.sku];
    if(!privateView)write(key+".saved",value);
    save(value);
  }
  const close=()=>{if(!busy){
    if(["angra","integritet","villkor"].includes(entry||"")&&!resume)history.replaceState(null,"","/butik"+location.search);
    setPanel(["product","terms","privacy","withdraw"].includes(panel)?resume:"");backTo("");fail("");
  }};
  function terms(){backTo(panel);setPanel("terms");}
  function privacy(){backTo(panel);setPanel("privacy");}
  function withdraw(){backTo(panel);setPanel("withdraw");}
  function recommendations(list:Product[]){
    const excluded=new Set([...cart.map(l=>l.sku),...list.map(p=>p.sku)]);
    const related=list.flatMap(p=>p.related);
    const matches=products.filter(p=>p.stock>0&&!excluded.has(p.sku)&&related.includes(p.sku));
    if(!matches.length)return null;
    return <aside className="pair"><h3>Passar ihop med ditt val</h3>{matches.slice(0,2).map(p=><div className="line" key={p.sku}>
      <button className="thumb" onClick={()=>open(p,true)}>{photo(p)}</button><button className="read" onClick={()=>open(p,true)}>{p.name}<small>{money(p.price_ore)}</small></button>
      <button className="outline" aria-label={"Lägg till "+p.name} onClick={()=>p.prompt||p.group?open(p,true):add(p,1,"",true)}>{p.prompt?"Anpassa":p.group?"Välj variant":"+ Lägg till"}</button></div>)}</aside>;
  }
  async function checkout(){
    if(!cart.length||stale||busy||(!preview&&(!accepted||!s.version)))return;
    if(preview){setPanel("demo");return;}
    setBusy(true);fail("");
    const id=read(cartKey+".id","")||crypto.randomUUID();write(cartKey+".id",id);
    try{
      const result=await request<{url:string}>("checkout",{id,total,lines:cart,accepted:true,termsVersion:s.version});
      if(new URL(result.url).origin!=="https://checkout.stripe.com")throw new Error("Ogiltig betallänk.");
      location.assign(result.url);
    }catch(e){
      fail(e instanceof Error?e.message:"Kunde inte öppna kassan.");accept(false);
      // A transport failure may hide an already-created session. Preserve its id
      // and stock snapshot so an idempotent retry can recover the same checkout.
      if(e instanceof RequestError&&e.status===409){
        try{const current=await request<Catalog>("catalog");if(current.settings?.version!==s.version)write(cartKey+".id","");setData(current);}catch{/* Keep the checkout error visible. */}
      }
      setBusy(false);
    }
  }
  const banner=preview?"Förhandsvisning · Exempelprodukter och testpriser":data?.test?"Testläge · Använd endast testkort":s.free?"Fri frakt från "+money(s.free):s.delivery;
  const status:Record<string,string>={reserved:"Inväntar betalningsbekräftelse",paid:"Betald",making:"Under tillverkning",packing:"Packas",sent:"Skickad",done:"Slutförd",return:"Retur registrerad",refunded:"Återbetald",expired:"Reservationen har löpt ut",review:"Kontrolleras"};
  if(!["order","terms","privacy","withdraw"].includes(panel)&&!data?.opened)return <div className={"store "+brand}><div className="preview-door"><div className="preview-photo"><img src={theme.hero} alt="" referrerPolicy="no-referrer"/></div><div className="waiting"><a href="/">← {theme.name}</a><h1>{error||(!data?"Hämtar butiken …":"Butiken är stängd")}</h1>{(data||error)&&<PreviewAccess onUnlock={setItems}/>}{error&&<button className="primary" onClick={()=>location.reload()}>Försök igen</button>}<div className="foot"><button onClick={withdraw}>Ångra köp</button><button onClick={terms}>Köpvillkor och retur</button><button onClick={privacy}>Integritet</button></div></div></div></div>;
  const title=s.hero||theme.title;
  const cover=s.cover||theme.hero;
  return <div className={"store "+brand}>
    {banner&&<div className="notice">{banner}{privateView&&<button className="lock-preview" onClick={lock}>Lås butiken</button>}{!preview&&!data?.test&&s.free>0&&s.delivery&&<span> · {s.delivery}</span>}</div>}
    <header className="shop-bar">
      <a className="shop-brand" href="/">{theme.name}</a>
      {data?.opened&&<form className="shop-find" role="search" onSubmit={e=>{e.preventDefault();go();input.current?.blur();}}>
        <Search size={19} aria-hidden="true"/>
        <input ref={input} type="search" aria-label="Sök i butiken" placeholder={hen?"Sök bland hönstillbehör…":garden?"Sök i odlingsbutiken…":"Sök bland hundtillbehör…"} list="suggest" value={query} onChange={e=>changeSearch(e.target.value)}/>
        <datalist id="suggest">{shopSearchSuggestions(allMatches,category).map(n=><option key={n} value={n}/>)}</datalist>
        <button aria-label="Visa sökresultat"><ArrowRight size={18}/></button>
      </form>}
      <nav aria-label="Butiksmeny">
        <button className="shop-help" onClick={terms}>Leverans & retur</button>
        <button aria-pressed={onlySaved} aria-label="Favoriter" onClick={()=>{reset();favorites(!onlySaved);go();}}><Heart fill={onlySaved?"currentColor":"none"} size={21}/>{saved.length>0&&<b>{saved.length}</b>}</button>
        <button aria-label={"Varukorg, "+count+" varor"} onClick={()=>setPanel("cart")}><ShoppingBag size={21}/><b>{count}</b>{count>0&&<span>{money(subtotal)}</span>}</button>
      </nav>
    </header>
    {data?.opened&&<>
    <section className={"shop-cover"+(!cover?" no-photo":"")}>
      {cover&&<img src={cover} alt="" referrerPolicy="no-referrer"/>}
      <div>
        <h1>{title}</h1>
        <p>{s.intro||theme.intro}</p>
        <button onClick={()=>browse("all")}>Se sortimentet <ArrowRight size={17}/></button>
        {personal&&<button onClick={()=>open(personal)}>Anpassa en vara</button>}
      </div>
    </section>
    <nav className="shop-paths" aria-label="Genvägar i sortimentet">
      {categories.slice(0,6).map(c=><button key={c} aria-pressed={category===c} onClick={()=>browse(c)}>
        {c}<ArrowDownRight size={15}/>
      </button>)}
      {categories.length>6&&<button onClick={()=>{setFiltersOpen(true);go();}}>Alla kategorier <SlidersHorizontal size={15}/></button>}
    </nav>
    <section className="shop-catalog" ref={shelf} aria-label="Sortiment">
      <div className="shop-toolbox">
        <h2>{onlySaved?"Favoriter":query.trim()?"Sökresultat":category==="all"?"Sortiment":category}
          <small role="status">{filtered.length} {filtered.length===1?"vara":"varor"}</small>
        </h2>
        <button className="shop-toggle" aria-expanded={filtersOpen} aria-controls="shop-filters" onClick={()=>setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal size={16}/> Filter{filterCount>0?" ("+filterCount+")":""}
        </button>
        <select aria-label="Sortera" value={sort} onChange={e=>{sortBy(e.target.value as ShopSort);setLimit(24);}}>
          <option value="featured">{query.trim()?"Relevans":"Utvalt"}</option><option value="price_asc">Lägst pris</option><option value="price_desc">Högst pris</option>
        </select>
        <div className="shop-view" role="group" aria-label="Visningsläge">
          <button aria-label="Rutnät" aria-pressed={!listView} onClick={()=>setListView(false)}><LayoutGrid size={18}/></button>
          <button aria-label="Lista" aria-pressed={listView} onClick={()=>setListView(true)}><List size={20}/></button>
        </div>
      </div>
      {hasFilters&&<div className="shop-active">
        {category!=="all"&&<button onClick={()=>chooseCategory("all")}>{category}<X size={14}/></button>}
        {query.trim()&&<button onClick={()=>changeSearch("")}>“{query}”<X size={14}/></button>}
        {cap&&<button onClick={()=>setCap("")}>Upp till {money(Math.round(Number(cap)*100))}<X size={14}/></button>}
        {inStock&&<button onClick={()=>setInStock(false)}>Kan beställas<X size={14}/></button>}
        {onlySaved&&<button onClick={()=>favorites(false)}>Favoriter<X size={14}/></button>}
        <button className="under" onClick={reset}>Rensa allt</button>
      </div>}
      <div className="shop-split">
        <aside id="shop-filters" aria-label="Filtrera sortiment" className={filtersOpen?"expanded":""}>
          {categoryChoices}
          <button className="shop-apply" onClick={()=>{setFiltersOpen(false);go();}}>Visa {filtered.length} {filtered.length===1?"vara":"varor"}</button>
        </aside>
        <div>
          
          {error&&!panel&&<p role="alert">{error}</p>}
          {!filtered.length&&<div className="shop-empty" role="status">
            <h3>{onlySaved&&!saved.length?"Inga favoriter ännu":products.length?"Inga träffar":"Inga varor just nu"}</h3>
            {onlySaved&&!saved.length&&<p>Tryck på hjärtat vid en vara för att spara den här.</p>}
            {products.length>0&&<button className="under" onClick={reset}>Visa hela sortimentet</button>}
          </div>}
          <div className={"shop-results"+(listView?" as-list":"")}>
            {filtered.slice(0,limit).map(p=><article key={p.sku} className="shop-item">
              <button className="shop-photo" onClick={()=>open(p)}>{photo(p)}</button>
              <button className="shop-heart" aria-label={"Spara "+p.name} aria-pressed={saved.includes(p.sku)} onClick={()=>like(p)}><Heart size={18} fill={saved.includes(p.sku)?"currentColor":"none"}/></button>
              <div className="shop-info">
                <small>{p.category}{p.variant?" · "+p.variant:""}</small>
                <h3><button onClick={()=>open(p)}>{p.name}</button></h3>
                {listView&&<p>{p.description.split("\n")[0]}</p>}
              </div>
              <div className="shop-quick">
                <strong>{money(p.price_ore)}</strong>
                <button disabled={stock(p)<=0} onClick={()=>p.prompt||p.group?open(p):add(p)}
                  aria-label={(!p.stock?"Slutsåld":stock(p)<=0?"Alla i korgen":p.prompt?"Anpassa":p.group?"Välj variant":"Lägg i varukorg")+" · "+p.name}>
                  {!!p.stock&&stock(p)>0&&!p.group&&!p.prompt&&<Plus size={16}/>}
                  {!p.stock?"Slutsåld":stock(p)<=0?"Alla i korgen":p.prompt?"Anpassa":p.group?"Välj variant":"Lägg till"}
                </button>
              </div>
            </article>)}
          </div>
          {filtered.length>limit&&<button className="shop-more" onClick={()=>setLimit(n=>n+24)}>Visa fler · {filtered.length-limit} kvar</button>}
        </div>
      </div>
    </section>
    {personal&&<section className="feature"><img loading="lazy" src={theme.band} alt=""/><div><h2 className={hen?"display-heading":""}>{preview?theme.focus:personal.name}</h2><p>{preview?theme.caption:personal.prompt}</p><button className="primary" onClick={()=>open(personal)}>Gör den personlig <ArrowRight size={17}/></button></div></section>}
    </>}
    <footer className="foot"><a href="/">← {theme.name}</a><button onClick={terms}>Köpvillkor och retur</button>{s.email&&<a href={"mailto:"+s.email}>{s.email}</a>}<button onClick={privacy}>Integritet</button><button onClick={withdraw}>Ångra köp</button></footer>
    {panel==="product"&&product&&<Dialog key={product.sku} label={product.category} close={close} wide>
      <div className="detail"><div><img className="large" src={product.images[image]} alt={product.name}/>
        {product.images.length>1&&product.images.map((src,i)=><button className="thumb" key={src} onClick={()=>showImage(i)} aria-label={"Bild "+(i+1)}><img alt="" src={src}/></button>)}</div>
        <div><h2>{product.name}</h2><p>{money(product.price_ore)} inkl. moms</p><p className="pre">{product.description}</p>
        {(product.identifier||product.maker||product.safety)&&<details><summary>Produktinformation och säkerhet</summary>
          {product.identifier&&<p>Modell eller artikelnummer · {product.identifier}</p>}{product.maker&&<p className="pre">Tillverkare · {product.maker}</p>}
          {product.responsible&&<p className="pre">Ansvarig inom EU · {product.responsible}</p>}{product.safety&&<p className="pre">{product.safety}</p>}
        </details>}
        {product.group&&<label>Variant<select value={product.sku} onChange={e=>open(products.find(x=>x.sku===e.target.value)!,extra)}>{products.filter(p=>p.group===product.group).map(p=><option value={p.sku} key={p.sku}>{p.variant} · {money(p.price_ore)}</option>)}</select></label>}
        {product.prompt&&<label>{product.prompt}<textarea maxLength={160} value={custom} onChange={e=>personalize(e.target.value)}/>{custom.trim()&&<output className="proof">{custom}</output>}</label>}
        <p>{product.lead}</p><div className="buy"><button aria-label="Minska" disabled={qty<=1} onClick={()=>quantity(qty-1)}><Minus size={16}/></button>{qty}<button aria-label="Öka" disabled={qty>=Math.min(50,stock(product))} onClick={()=>quantity(qty+1)}><Plus size={16}/></button>
        <button className="primary" disabled={stock(product)<qty||!!product.prompt&&!custom.trim()} onClick={()=>add(product,qty,custom,extra)}>{stock(product)<qty?"Ej tillgänglig":"Lägg i varukorg · "+money(qty*product.price_ore)}</button></div>
        {error&&<p role="alert">{error}</p>}
        {recommendations([product])}</div>
      </div></Dialog>}
    {panel==="cart"&&<Dialog label={"Varukorg ("+count+")"} close={close}>
      {!cart.length?<><h2>Varukorgen är tom</h2><button className="primary" onClick={()=>{close();go();}}>Utforska sortimentet</button></>:
      <fieldset disabled={busy}>
      {s.free>0&&<div className="meter">{shipping?money(s.free-subtotal)+" kvar till fri frakt":"Du har fri frakt"}<progress value={Math.min(subtotal,s.free)} max={s.free}/></div>}
      {cart.map((l,i)=>{const p=products.find(x=>x.sku===l.sku);return <div className="line" key={i}>
        {p?<button className="thumb" onClick={()=>open(p)}>{photo(p)}</button>:<span/>}
        <div><strong>{p?.name||"Varan är inte längre tillgänglig"}</strong><small>{p?.variant}</small>
          {l.text&&<small className="pre">{l.text}</small>}
          <div className="buy"><button aria-label="Minska" onClick={()=>step(i,-1)}><Minus size={16}/></button>{l.quantity}
          <button aria-label="Öka" disabled={!p||stock(p)<=0||l.quantity>=50} onClick={()=>step(i,1)}><Plus size={16}/></button>
          <button className="under" onClick={()=>step(i,-l.quantity)}>Ta bort</button></div></div>
        <span>{p&&money(p.price_ore*l.quantity)}</span></div>;})}
      <div className="summary"><p>Varor <span>{money(subtotal)}</span></p><p>Frakt <span>{money(shipping)}</span></p><p><strong>Totalt inkl. moms</strong><strong>{money(total)}</strong></p>
      <small>{s.delivery}</small><button className="under" onClick={terms}>Leverans, köpvillkor och retur</button>
      {!preview&&<><small>{s.seller} · {s.reg} · {s.email}{s.phone?" · "+s.phone:""}</small><label className="approval"><input type="checkbox" required checked={accepted} onChange={e=>accept(e.target.checked)}/> Jag har läst och godkänner köpvillkoren</label></>}
      {stale&&<p role="alert">En vara har ändrats. Minska antalet eller ta bort varan och välj igen.</p>}
      {error&&<p role="alert">{error}</p>}
      <button className="primary" disabled={busy||stale||(!preview&&(!accepted||!s.version))} onClick={checkout}>{busy?"Öppnar …":preview?"Prova kassan":"Till kassan"} · {money(total)} <ArrowRight size={18}/></button>
      <button className="continue" onClick={close}>Fortsätt handla</button></div>
      {recommendations(products.filter(p=>cart.some(l=>l.sku===p.sku)))}
      </fieldset>}
    </Dialog>}
    {panel==="demo"&&<Dialog label="Provkassa" close={()=>setPanel("cart")}><h2>Din beställning</h2><p>Förhandsvisning. Inget skickas och inga pengar dras.</p>
      {cart.map((l,i)=><p key={i}>{l.quantity} × {products.find(p=>p.sku===l.sku)?.name} {l.text}</p>)}<p>Totalt med frakt {money(total)}</p>
      <button className="primary" onClick={()=>{change([]);setPanel("finish");}}>Simulera köp</button></Dialog>}
    {panel==="finish"&&<Dialog label="Förhandsvisning" close={close}><Check/><h2>Testet är klart</h2><p>Ingen order har skapats.</p><button className="primary" onClick={close}>Tillbaka till butiken</button></Dialog>}
    {panel==="terms"&&<Dialog label="Köpvillkor och retur" close={close}><h2>{s.seller||theme.name}</h2><p>{s.reg} {s.address}</p><p>{s.email}{s.phone?" · "+s.phone:""}</p>{s.returns&&<p>Returadress · {s.returns}</p>}<p>{s.delivery}</p>
      {s.free>0&&<p>Fri frakt från {money(s.free)}.</p>}<p className="pre">{s.terms||(preview?"Exempelvy. Inga beställningar tas emot.":"Kontaktinformation och villkor för din beställning finns i orderbekräftelsen.")}</p><button className="under" onClick={privacy}>Integritetsinformation</button><button className="under" onClick={withdraw}>Ångra köp</button></Dialog>}
    {panel==="privacy"&&<Dialog label="Integritetsinformation" close={close}><h2>{s.seller||theme.name}</h2><p className="pre">{s.notice||(preview?"Exempelvy. Inga beställningar tas emot.":"Information om behandlingen av din beställning finns i orderbekräftelsen. Kontakta info@auroramedia.se om du behöver en kopia.")}</p>{s.privacy&&!s.privacy.includes("/butik/integritet")&&<a href={s.privacy}>Integritetspolicy</a>}</Dialog>}
    {panel==="withdraw"&&<Dialog label="Ångra köp" close={close}><Withdrawal preview={preview} number={receipt?.number} done={()=>register(true)}/></Dialog>}
    {panel==="order"&&<Dialog label="Din order" close={()=>{history.replaceState(null,"",location.pathname);close();}}>
      {receipt?<><h2>{status[receipt.status]} · #{receipt.number}</h2>
      {receipt.items.map((p,i)=><p key={i}>{p.quantity} × {p.name}</p>)}<p>{money(receipt.total)}</p>
      {receipt.tracking&&<a className="under" href={receipt.tracking} rel="noreferrer">Spåra leverans</a>}
      <p>Spara länken för att följa leveransen eller begära retur.</p>
      {receipt.paid&&receipt.status!=="refunded"&&<button className="primary" onClick={withdraw}>Ångra köp</button>}
       {(receipt.requested||withdrawn)&&<p>Din returbegäran har registrerats.</p>}</>:!error&&<p>Hämtar order …</p>}{error&&<p role="alert">{error}</p>}
    </Dialog>}
  </div>;
}
